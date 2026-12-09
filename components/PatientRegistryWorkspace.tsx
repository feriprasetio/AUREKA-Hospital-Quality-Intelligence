'use client'

import PatientIndexTab from '@/components/patient-registry/PatientIndexTab'
import PatientMedicalRecordsAnalytics from '@/components/patient-registry/PatientMedicalRecordsAnalytics'

type Room = { id: number; name: string }
type PatientRegistryTab = 'directory' | 'patterns' | 'analysis'

type Props = {
  rooms: Room[]
  initialRoomId: number | null
  isAdmin: boolean
  canViewAllRooms: boolean
  lockRoomScope?: boolean
  registryTab?: PatientRegistryTab
  search: string
  onClearSearch: () => void
  patternTab?: 'icd' | 'los' | 'readmisi' | 'visite' | 'pemulangan' | 'case-mix'
  onRegistryTabChange?: (tab: PatientRegistryTab) => void
  onAskNara?: (prompt: string, pageContext: string) => void
}

export default function PatientRegistryWorkspace({
  rooms,
  initialRoomId,
  isAdmin,
  canViewAllRooms,
  lockRoomScope = false,
  registryTab = 'directory',
  search,
  onClearSearch,
  onRegistryTabChange,
  patternTab = 'icd',
  onAskNara,
}: Props) {
  return (
    <section className="patientRegistry" aria-label="Register Pasien">
      {registryTab === 'directory' ? (
        <PatientIndexTab isAdmin={isAdmin} rooms={rooms} initialRoomId={initialRoomId} lockRoomScope={lockRoomScope} search={search} onClearSearch={onClearSearch} />
      ) : (
        <PatientMedicalRecordsAnalytics
          rooms={rooms}
          searchQuery={registryTab === 'analysis' && patternTab === 'icd' ? search : ''}
          view={registryTab === 'patterns' ? 'overview' : patternTab}
          onOpenPatterns={() => onRegistryTabChange?.('analysis')}
          onBack={() => onRegistryTabChange?.('patterns')}
          onAskNara={onAskNara}
          initialRoomId={initialRoomId}
          canViewAllRooms={canViewAllRooms}
          lockRoomScope={lockRoomScope}
        />
      )}
    </section>
  )
}
