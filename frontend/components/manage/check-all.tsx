'use client';

/** One box that ticks or clears every checkbox of a form (by the form's id and the boxes' name) */
export function CheckAll({ form, name, label }: { form: string; name: string; label: string }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      defaultChecked
      onChange={(event) => {
        const on = event.currentTarget.checked;
        document
          .querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"][name="${name}"]`)
          .forEach((box) => {
            box.checked = on;
          });
      }}
      className="h-4 w-4 accent-brand"
    />
  );
}
