import { useId, type InputHTMLAttributes } from 'react'

interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  hint?: string
  error?: string
}

export function InputField({ label, hint, error, id: providedId, ...props }: InputFieldProps) {
  const generatedId = useId()
  const id = providedId ?? generatedId
  const supportId = hint || error ? `${id}-support` : undefined

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={supportId} aria-invalid={Boolean(error)} {...props} />
      {(error || hint) && (
        <p className={error ? 'field__support field__support--error' : 'field__support'} id={supportId}>
          {error ?? hint}
        </p>
      )}
    </div>
  )
}
