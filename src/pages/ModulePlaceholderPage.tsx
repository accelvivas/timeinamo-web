import { Construction } from 'lucide-react'
import { EmptyStateShell } from '../components/ui/EmptyStateShell'
import { InputField } from '../components/ui/InputField'
import { PageSectionHeader } from '../components/ui/PageSectionHeader'

interface ModulePlaceholderPageProps {
  module: 'Attendance' | 'Journal' | 'Progress' | 'Settings'
  showTimezone?: boolean
}

const descriptions = {
  Attendance: 'Time entries and attendance controls will be introduced in a later module.',
  Journal: 'Activity logging and journal entries will be introduced in a later module.',
  Progress: 'Required-hours progress and reporting will be introduced in a later module.',
  Settings: 'Profile, work schedule, and display preferences will be introduced in a later module.',
}

export function ModulePlaceholderPage({ module, showTimezone = false }: ModulePlaceholderPageProps) {
  return (
    <div className="page-stack">
      <PageSectionHeader eyebrow="Module" title={module} description={descriptions[module]} />
      <EmptyStateShell
        icon={Construction}
        title={`${module} is not available yet`}
        description="This route is active so the application structure can be tested without implying finished functionality."
      >
        {showTimezone && (
          <InputField
            label="Default timezone"
            value="Asia/Manila"
            hint="Editing will be enabled with the Settings module."
            readOnly
          />
        )}
      </EmptyStateShell>
    </div>
  )
}
