interface PageSectionHeaderProps {
  eyebrow: string
  title: string
  description: string
}

export function PageSectionHeader({ eyebrow, title, description }: PageSectionHeaderProps) {
  return (
    <header className="section-header">
      <p className="eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  )
}
