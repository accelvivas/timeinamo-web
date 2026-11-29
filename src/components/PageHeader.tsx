import { Brand } from './Brand'

export function PageHeader({ title }: { title: string }) {
  return (
    <header className="page-header">
      <div className="page-header__mobile-brand"><Brand compact /></div>
      <div>
        <p className="page-header__context">TimeInamo workspace</p>
        <p className="page-header__title">{title}</p>
      </div>
      <span className="page-header__local">Stored locally</span>
    </header>
  )
}
