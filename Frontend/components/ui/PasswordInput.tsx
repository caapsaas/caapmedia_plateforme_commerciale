import React, { InputHTMLAttributes, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useI18n } from '../../i18n';
import IconSwap from './IconSwap';

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

const PasswordInput: React.FC<PasswordInputProps> = ({ className = '', disabled, ...inputProps }) => {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...inputProps}
        type={visible ? 'text' : 'password'}
        disabled={disabled}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        disabled={disabled}
        aria-label={t(visible ? 'common.hidePassword' : 'common.showPassword')}
        aria-pressed={visible}
        title={t(visible ? 'common.hidePassword' : 'common.showPassword')}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-slate-500 transition-colors duration-120 hover:text-slate-800 active:scale-[0.95] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c6e911] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <IconSwap
          activeKey={visible ? 'visible' : 'hidden'}
          icons={{
            hidden: <Eye aria-hidden="true" className="h-4.5 w-4.5" />,
            visible: <EyeOff aria-hidden="true" className="h-4.5 w-4.5" />,
          }}
        />
      </button>
    </div>
  );
};

export default PasswordInput;
