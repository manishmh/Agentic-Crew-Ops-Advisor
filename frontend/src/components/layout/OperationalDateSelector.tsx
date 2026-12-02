import { CalendarDays } from "lucide-react";
import { isValidOperationalDate, todayUtcDate } from "../../data/operationalDate";

/**
 * Compact global operational-date selector. Lives in the existing header
 * (no new bar): native date input plus a Today shortcut. Any valid calendar
 * date is accepted; invalid/cleared input keeps the current selection.
 */
export function OperationalDateSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className="op-date" role="group" aria-label="Operational snapshot date">
      <CalendarDays size={14} aria-hidden="true" />
      <input
        type="date"
        className="op-date-input"
        value={value}
        aria-label="Operational snapshot date (synthetic data)"
        title="Operational snapshot date — synthetic data rebased onto this date"
        onChange={(event) => {
          if (isValidOperationalDate(event.target.value)) onChange(event.target.value);
        }}
      />
      <button
        type="button"
        className="op-date-today"
        title="Reset to today (UTC)"
        aria-label="Reset operational date to today"
        onClick={() => onChange(todayUtcDate())}
      >
        Today
      </button>
    </div>
  );
}
