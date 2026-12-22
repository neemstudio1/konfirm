import { Spot } from '../components/spots'
import { Card, PageHeader } from '../components/ui'

// Page vide, titrée : l'écran sera construit par son module.
export default function PagePrevue({ titre, module }: { titre: string; module: string }) {
  return (
    <>
      <PageHeader title={titre} />
      <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Spot k="hourglass" size={88} />
        <p className="text-[15px] font-semibold">Cet écran arrive bientôt.</p>
        <p className="text-[13px] text-muted">Il sera construit avec le module {module}.</p>
      </Card>
    </>
  )
}
