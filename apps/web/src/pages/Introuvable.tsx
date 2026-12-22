import { Link } from 'react-router-dom'
import { Spot } from '../components/spots'
import { Card, PageHeader } from '../components/ui'

export default function Introuvable() {
  return (
    <>
      <PageHeader title="Page introuvable" eyebrow="Oups" />
      <Card className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <Spot k="boxes" size={88} />
        <p className="text-[15px] font-semibold">Ce colis s’est perdu en route.</p>
        <Link to="/" className="text-[13px] font-semibold text-brandink hover:underline">
          Revenir au tableau de bord
        </Link>
      </Card>
    </>
  )
}
