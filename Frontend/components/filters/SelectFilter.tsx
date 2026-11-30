import React from 'react';
import FormSelect from '../ui/FormSelect';

interface SelectFilterProps {
    label: string;
    name: string;
    value: string;
    onChange: (e: { target: { value: string; name?: string } }) => void;
    options: { value: string; label: string }[];
    placeholder: string;
}

const SelectFilter: React.FC<SelectFilterProps> = ({ label, name, value, onChange, options, placeholder }) => {
    const allOptions = React.useMemo(
        () => [{ value: '', label: placeholder }, ...options],
        [options, placeholder],
    );

    return (
        <FormSelect
            label={label}
            name={name}
            value={value}
            onChange={onChange}
            options={allOptions}
            placeholder={placeholder}
        />
    );
};

export default SelectFilter;