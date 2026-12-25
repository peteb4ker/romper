import React from "react";

interface WizardErrorMessageProps {
  errorMessage: null | string;
}

const WizardErrorMessage: React.FC<WizardErrorMessageProps> = ({
  errorMessage,
}) => {
  if (!errorMessage) return null;
  return (
    <div
      className="mt-4 text-[13px] text-accent-danger"
      data-testid="wizard-error"
      role="alert"
    >
      {errorMessage}
    </div>
  );
};

export default WizardErrorMessage;
