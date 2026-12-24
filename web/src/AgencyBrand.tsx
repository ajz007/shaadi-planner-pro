import { createContext } from 'react'
import './agency-brand.css'

export type AgencyBrand = { name: string; logoUrl?: string; color?: string }

// The agency whose name heads the pages printed from a wedding.
export const PrintBrand = createContext<AgencyBrand | undefined>(undefined)

// An agency's logo and name. Its colour only draws the line, so text stays readable in any colour.
export function AgencyMark({ brand, label }: { brand: AgencyBrand; label?: string }) {
  return <p className="agency-mark" style={brand.color ? { borderColor: brand.color } : undefined}>
    {brand.logoUrl && <img src={brand.logoUrl} alt="" />}
    <span>{label && <small>{label}</small>}{brand.name}</span>
  </p>
}

// Closes a guest page, after the couple's own design.
export function PlannedBy({ brand }: { brand?: AgencyBrand }) {
  return brand ? <div className="agency-planned-by"><AgencyMark brand={brand} label="Planned by" /></div> : null
}
