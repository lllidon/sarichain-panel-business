export default function FormField({ label, name, value, onChange, type = 'text', placeholder, required = false, options, hint, min, max, step, disabled, labelAccessory }) {
  const common = {
    id: name, name, value: value ?? '', required, disabled,
    onChange: (event) => onChange?.(event.target.value),
    placeholder, min, max, step,
  };
  return (
    <label className="form-field" htmlFor={name}>
      {labelAccessory
        ? <div className="form-field-label-row">
            <span>{label}{required && <i> *</i>}</span>
            <span className="form-field-label-accessory">{labelAccessory}</span>
          </div>
        : <span>{label}{required && <i> *</i>}</span>}
      {options
        ? <select {...common}><option value="">انتخاب کنید</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        : type === 'textarea'
          ? <textarea {...common} rows={3} />
          : <input {...common} type={type} />}
      {hint && <small>{hint}</small>}
    </label>
  );
}