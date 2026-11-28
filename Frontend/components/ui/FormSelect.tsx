import React from 'react';
import ErpSelect from './ErpSelect';

interface FormSelectProps {
  label?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  options: Array<{ value: string | number; label: string; description?: string; disabled?: boolean }>;
  placeholder?: string;
  value?: string | number;
  defaultValue?: string | number;
  name?: string;
  disabled?: boolean;
  className?: string;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
}

const FormSelect: React.FC<FormSelectProps> = ({
  label,
  error,
  helperText,
  required,
  options,
  placeholder,
  value,
  defaultValue,
  name,
  disabled,
  className,
  onChange,
}) => {
  const [internalValue, setInternalValue] = React.useState<string | number>(defaultValue ?? '');
  const resolvedValue = value !== undefined ? value : internalValue;

  return (
    <ErpSelect<string | number>
      label={label}
      error={error}
      helperText={helperText}
      required={required}
      options={options}
      placeholder={placeholder}
      value={resolvedValue}
      disabled={disabled}
      className={className}
      onChange={(nextVal) => {
        if (value === undefined) setInternalValue(nextVal);
        onChange?.({ target: { value: String(nextVal), name } });
      }}
    />
  );
};

export default FormSelect;
