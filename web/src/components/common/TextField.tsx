import { type ComponentPropsWithRef, type PropsWithChildren, type ReactNode, useId } from 'react';

interface FieldPresentationProps {
  label: ReactNode;
  /** Class for the label wrapper; className remains the native control class. */
  fieldClassName?: string;
  labelClassName?: string;
  supportingText?: string;
  supportingTextClassName?: string;
}

type TextFieldProps = FieldPresentationProps & ComponentPropsWithRef<'input'>;
type TextAreaFieldProps = FieldPresentationProps & ComponentPropsWithRef<'textarea'>;

function useFieldDescription(id: string | undefined, describedBy: string | undefined, supportingText: string | undefined) {
  const generatedId = useId();
  const supportingId = supportingText === undefined ? undefined : `${generatedId}-supporting`;
  return {
    id: id ?? generatedId,
    labelId: `${generatedId}-label`,
    supportingId,
    describedBy: supportingId ? [describedBy, supportingId].filter(Boolean).join(' ') : describedBy
  };
}

function FieldFrame({
  label,
  fieldClassName,
  labelClassName,
  supportingText,
  supportingTextClassName,
  controlId,
  labelId,
  supportingId,
  children
}: PropsWithChildren<FieldPresentationProps & { controlId: string; labelId: string; supportingId?: string }>) {
  return (
    <label className={`field${fieldClassName ? ` ${fieldClassName}` : ''}`} htmlFor={controlId}>
      <span id={labelId} className={labelClassName}>{label}</span>
      {children}
      {supportingText !== undefined ? <small id={supportingId} className={supportingTextClassName}>{supportingText}</small> : null}
    </label>
  );
}

export function TextField({
  label,
  fieldClassName,
  labelClassName,
  supportingText,
  supportingTextClassName,
  ...inputProps
}: TextFieldProps) {
  const field = useFieldDescription(inputProps.id, inputProps['aria-describedby'], supportingText);
  return (
    <FieldFrame label={label} fieldClassName={fieldClassName} labelClassName={labelClassName} supportingText={supportingText}
      supportingTextClassName={supportingTextClassName} controlId={field.id} labelId={field.labelId} supportingId={field.supportingId}>
      <input {...inputProps} id={field.id} aria-describedby={field.describedBy}
        aria-labelledby={inputProps['aria-labelledby'] ?? (inputProps['aria-label'] === undefined ? field.labelId : undefined)} />
    </FieldFrame>
  );
}

export function TextAreaField({
  label,
  fieldClassName,
  labelClassName,
  supportingText,
  supportingTextClassName,
  ...textareaProps
}: TextAreaFieldProps) {
  const field = useFieldDescription(textareaProps.id, textareaProps['aria-describedby'], supportingText);
  return (
    <FieldFrame label={label} fieldClassName={fieldClassName} labelClassName={labelClassName} supportingText={supportingText}
      supportingTextClassName={supportingTextClassName} controlId={field.id} labelId={field.labelId} supportingId={field.supportingId}>
      <textarea {...textareaProps} id={field.id} aria-describedby={field.describedBy}
        aria-labelledby={textareaProps['aria-labelledby'] ?? (textareaProps['aria-label'] === undefined ? field.labelId : undefined)} />
    </FieldFrame>
  );
}
