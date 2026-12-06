-- Existing financial history is preserved. Reconciliation is read-only.
alter table payments add column submission_ref uuid unique,
 add column actor_id uuid, add column reverses_id bigint unique references payments(id) on delete restrict;
alter table payments drop constraint payments_amount_check;
alter table payments add constraint payment_direction check (
 (reverses_id is null and amount>0) or (reverses_id is not null and amount<0 and length(trim(transaction_notes))>0));
alter table payments drop constraint payments_student_id_fkey;
alter table payments add foreign key(student_id) references students(id) on delete restrict;
revoke insert,update,delete on payments from authenticated;
revoke delete,update on fee_structures from authenticated;
create function hostel_private.derive_fee() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then new.total_paid:=0; end if;
 new.total_payable:=new.yearly_fee+new.electricity_fee+new.non_refundable_fee;
 new.balance_amount:=new.total_payable-new.total_paid;
 new.payment_status:=case when new.balance_amount<=0 then 'Fully Paid'::public.payment_status
  when new.total_paid>0 then 'Partially Paid'::public.payment_status else 'Pending'::public.payment_status end;
 return new;
end $$;
create trigger derive_fee before insert or update on fee_structures for each row execute function hostel_private.derive_fee();
grant update(payment_plan,yearly_fee,electricity_fee,non_refundable_fee) on fee_structures to authenticated;

create view payment_reconciliation with (security_invoker=true) as
 select f.student_id,f.total_paid,coalesce(sum(p.amount),0) as receipt_total,f.balance_amount,f.total_payable
 from fee_structures f left join payments p on p.student_id=f.student_id group by f.id
 having f.total_paid<>coalesce(sum(p.amount),0) or f.balance_amount<>f.total_payable-coalesce(sum(p.amount),0)
 union all select p.student_id,null,sum(p.amount),null,null from payments p
 where not exists(select from fee_structures f where f.student_id=p.student_id) group by p.student_id;
revoke all on payment_reconciliation from public,anon,authenticated;
grant select on payment_reconciliation to authenticated;

create function public.record_rent(p_student bigint,p_ref uuid,p_amount numeric,p_mode payment_mode,p_method payment_method,
 p_date date,p_note text,p_reverses bigint default null) returns payments
language plpgsql security definer set search_path=public,pg_temp as $$
declare actor admins; fee fee_structures; receipt payments; original payments; section bigint; collected numeric;
begin
 select building_id into strict section from students where id=p_student for share;
 select * into strict actor from admins where auth_user_id=auth.uid() and is_active
 and (role='super' or assigned_building_id=section) for share;
 select * into strict fee from fee_structures where student_id=p_student for update;
 if p_ref is null or p_amount is null or p_amount<>round(p_amount,2) or p_amount='NaN'::numeric
 or p_date is null or p_mode is null or (p_mode='Online')<>(p_method is not null)
 then raise exception 'Invalid receipt fields'; end if;
 select * into receipt from payments where submission_ref=p_ref;
 if found then
   if (receipt.student_id,receipt.actor_id,receipt.amount,receipt.payment_mode,receipt.payment_method,
       receipt.payment_date,receipt.transaction_notes,receipt.reverses_id) is distinct from
      (p_student,actor.auth_user_id,p_amount,p_mode,p_method,p_date,p_note,p_reverses)
    then raise exception 'Submission reference used for different receipt'; end if;
   return receipt;
 end if;
 select coalesce(sum(amount),0) into collected from payments where student_id=p_student;
 if fee.total_paid<>collected or fee.balance_amount<>fee.total_payable-collected then
   raise exception 'Reconcile the existing fee balance before recording a receipt'; end if;
 if p_reverses is not null then
   select * into strict original from payments where id=p_reverses and student_id=p_student and reverses_id is null;
   if actor.role<>'super' or nullif(trim(p_note),'') is null or p_amount<>-original.amount or
    (p_mode,p_method) is distinct from (original.payment_mode,original.payment_method)
    then raise exception 'Invalid payment reversal'; end if;
 elsif p_amount<=0 then raise exception 'Enter a positive payment amount'; end if;
 insert into payments(student_id,amount,payment_mode,payment_method,payment_date,received_by,actor_id,transaction_notes,submission_ref,reverses_id)
 values(p_student,p_amount,p_mode,p_method,p_date,coalesce(actor.name,actor.username),actor.auth_user_id,p_note,p_ref,p_reverses)
 returning * into receipt;
 update fee_structures set total_paid=collected+p_amount where id=fee.id;
 return receipt;
end $$;
revoke all on function record_rent(bigint,uuid,numeric,payment_mode,payment_method,date,text,bigint) from public,anon;
grant execute on function record_rent(bigint,uuid,numeric,payment_mode,payment_method,date,text,bigint) to authenticated;

create unique index one_bed_per_student on beds(student_id) where student_id is not null;
create unique index one_student_per_bed on students(bed_id) where bed_id is not null;
create unique index one_open_allocation on student_allocation_history(student_id) where released_at is null;
alter table beds add constraint bed_occupied_consistent check(is_occupied=(student_id is not null)) not valid;
-- Strict new writes. Flag inconsistent historical assignments for operator review.
revoke update,insert on beds from authenticated;
grant update(label),insert(unit_id,label,is_occupied) on beds to authenticated;
create function hostel_private.guard_bed() returns trigger language plpgsql as $$
begin
 if tg_op='DELETE' and old.is_occupied then raise exception 'Release the occupied bed first'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger guard_occupied_bed before delete on beds for each row execute function hostel_private.guard_bed();
revoke delete on students from authenticated;
revoke update(building_id,status) on students from authenticated;
revoke update on units from authenticated;
grant update(label,notes) on units to authenticated;
create or replace function public.trg_bed_after_change() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare unit bigint:=coalesce(new.unit_id,old.unit_id);
begin
 perform 1 from units where id=unit for update;
 perform recompute_unit_occupancy(unit);
 return null;
end $$;

create function public.place_resident(p_student bigint,p_bed bigint,p_expected bigint,p_section bigint default null,
 p_status student_status default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare s students; dest beds; section bigint; next_status student_status;
begin
 select * into strict s from students where id=p_student for update;
 section:=coalesce(p_section,s.building_id);
 next_status:=coalesce(p_status,s.status);
 perform 1 from admins where auth_user_id=auth.uid() and is_active and
 (role='super' or (assigned_building_id=s.building_id and assigned_building_id=section)) for share;
 if not found then raise exception 'Placement access denied'; end if;
 if s.bed_id is distinct from p_expected then raise exception 'Assignment changed. Refresh and try again.'; end if;
 if p_bed is not null then
   select b.* into strict dest from beds b join units u on u.id=b.unit_id where b.id=p_bed and u.building_id=section for update of b;
   if next_status<>'active' or (dest.is_occupied and dest.student_id is distinct from s.id) then raise exception 'Bed unavailable'; end if;
 end if;
 if s.bed_id is distinct from p_bed then
   if s.bed_id is not null then
     update beds set student_id=null,is_occupied=false where id=s.bed_id and student_id=s.id;
     if not found then raise exception 'Reconcile conflicting existing assignment'; end if;
   end if;
   update student_allocation_history set released_at=now(),release_reason=case when p_bed is null then 'Released' else 'Transferred' end
    where student_id=s.id and released_at is null;
   if p_bed is not null then
     update beds set student_id=s.id,is_occupied=true where id=p_bed;
     insert into student_allocation_history(student_id,building_id,unit_id,bed_id) values(s.id,section,dest.unit_id,dest.id);
   end if;
 end if;
 update students set bed_id=p_bed,building_id=section,status=next_status where id=s.id;
end $$;
revoke all on function place_resident(bigint,bigint,bigint,bigint,student_status) from public,anon;
grant execute on function place_resident(bigint,bigint,bigint,bigint,student_status) to authenticated;
