import { useEffect, useMemo, useState } from 'react';
import { Edit, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  fetchFoodMenu,
  updateFoodMenuItems,
  type FoodMenuRowEnriched,
  type MealType,
} from '../../data/foodMenu';

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];
const MEALS: MealType[] = ['Breakfast', 'Lunch', 'Dinner'];

export default function AdminFoodMenu() {
  const [menu, setMenu] = useState<FoodMenuRowEnriched[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchFoodMenu(null)
      .then((rows) => {
        if (!cancelled) setMenu(rows);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const menuByKey = useMemo(() => {
    const grouped = new Map<string, FoodMenuRowEnriched[]>();
    menu.forEach((row) => {
      const key = `${row.day_of_week}|${row.meal_type}`;
      const rows = grouped.get(key) ?? [];
      rows.push(row);
      grouped.set(key, rows);
    });
    return grouped;
  }, [menu]);

  const getCellKey = (day: string, meal: MealType) => `${day}|${meal}`;

  const getCellRows = (day: string, meal: MealType) =>
    menuByKey.get(getCellKey(day, meal)) ?? [];

  const handleEdit = (day: string, meal: MealType) => {
    const rows = getCellRows(day, meal);
    if (new Set(rows.map((row) => row.items)).size > 1) return;
    setEditingKey(getCellKey(day, meal));
    setEditValue([...new Set(rows.map((row) => row.items))].join('\n'));
  };

  const handleCancel = () => {
    setEditingKey(null);
    setEditValue('');
  };

  const handleSave = async (day: string, meal: MealType) => {
    const rows = getCellRows(day, meal);
    if (new Set(rows.map((row) => row.items)).size > 1) {
      setEditingKey(null);
      setEditValue('');
      toast.error('This menu cell has multiple underlying values and is read-only.');
      return;
    }
    setSaving(true);
    try {
      await Promise.all(rows.map((row) => updateFoodMenuItems(row.id, editValue)));
      const key = getCellKey(day, meal);
      setMenu((prev) =>
        prev.map((row) =>
          `${row.day_of_week}|${row.meal_type}` === key
            ? { ...row, items: editValue }
            : row,
        ),
      );
      setEditingKey(null);
      setEditValue('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && menu.length === 0) {
    return <div className="text-gray-600">Loading…</div>;
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-baseline sm:justify-between mb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#B85138] font-semibold mb-1">
            PG Property
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 break-words">
            Food Menu Management
          </h1>
        </div>
      </div>

      {error && (
        <div className="mb-4 text-red-700 bg-red-50 border border-red-200 p-3 rounded-lg text-sm">
          Failed to load menu: {error}
        </div>
      )}

      <div className="bg-[#FBE6DD] border border-[#F2C8B5] rounded-lg p-4 mb-6">
        <p className="text-sm text-[#92402C]">
          Click the edit icon to modify menu items. Changes will be visible to
          students immediately.
        </p>
      </div>

      {menu.length === 0 ? (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-12 text-center text-gray-500 text-sm">
          No menu items yet for this PG property.
        </div>
      ) : (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-200">
                      <th className="text-left py-3 px-4 text-sm font-medium text-gray-700">
                        Day
                      </th>
                      {MEALS.map((meal) => (
                        <th
                          key={meal}
                          className="text-left py-3 px-4 text-sm font-medium text-gray-700"
                        >
                          {meal}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DAYS.map((day) => (
                      <tr key={day} className="border-b border-gray-100 last:border-0">
                        <td className="py-3 px-4 text-sm font-medium text-gray-800">
                          {day}
                        </td>
                        {MEALS.map((meal) => {
                          const cellRows = getCellRows(day, meal);
                          const cellKey = getCellKey(day, meal);
                          if (cellRows.length === 0) {
                            return (
                              <td
                                key={meal}
                                className="py-3 px-4 text-sm text-gray-400"
                              >
                                —
                              </td>
                            );
                          }
                          const cellValues = [...new Set(cellRows.map((row) => row.items))];
                          const hasDivergentValues = cellValues.length > 1;
                          const isEditing = editingKey === cellKey;
                          return (
                            <td key={meal} className="py-3 px-4 align-top">
                              {hasDivergentValues ? (
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-amber-700">
                                    Multiple menu values
                                  </p>
                                  <p className="text-sm text-gray-700 whitespace-pre-line">
                                    {cellValues.join('\n')}
                                  </p>
                                </div>
                              ) : isEditing ? (
                                <div className="flex flex-col gap-2">
                                  <textarea
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    className="w-full px-2 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#B85138]"
                                    rows={3}
                                  />
                                  <div className="flex gap-1">
                                    <button
                                      onClick={() => handleSave(day, meal)}
                                      disabled={saving}
                                      className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                                    >
                                      <Check className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={handleCancel}
                                      className="p-1 text-red-600 hover:bg-red-50 rounded"
                                    >
                                      <X className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex justify-between items-start gap-2">
                                  <p className="text-sm text-gray-700 flex-1 whitespace-pre-line">
                                    {cellValues[0]}
                                  </p>
                                  <button
                                    onClick={() => handleEdit(day, meal)}
                                    className="p-1 text-[#B85138] hover:bg-[#FBE6DD] rounded shrink-0"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
      )}
    </div>
  );
}
