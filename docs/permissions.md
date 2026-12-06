# Installation permissions

| Account | Read | Change |
| --- | --- | --- |
| Anonymous | Published room availability and advertised building prices | Request recovery for a registered channel |
| Active resident | Own admission, bed, fees, receipts, complaints and requests. Own section and property-wide notices and meals | Submit complaints, request a visit or room change, withdraw pending requests, manage own Auth credentials |
| Active building staff | Residents and operational records in the assigned building, including retained documents | Admit residents, manage beds, record rent, review requests, log visitors, maintain section notices and menus |
| Delegated superadmin | All sections and staff profiles | Cross-section operations, property settings, staff onboarding and delegated staff management |
| Primary owner | Same operational access as a delegated superadmin | Same management workflows. The owner profile is protected, including from their own staff-management screen |
| Inactive or unlinked account | Public information. An inactive staff member can read their own staff status | No privileged operations |

Shared announcements and menus with no building apply to all active members. Only active superadmins publish across the property. Residents cannot view retained identity images through the portal. Staff may leave portal access disabled at admission and enable it later by editing the resident and choosing an individual initial password. Deliver initial credentials privately. A duplicate login requires operator investigation.

Supabase project owners, database operators and Auth administrators control the underlying infrastructure. Assign those accounts separately, require MFA, and record emergency changes.