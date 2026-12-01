import { ArrowRight } from '@phosphor-icons/react'
import { useEffect } from 'react'
import { globe } from '../globe/controller'
import { useApp } from '../store'
import { BrandMark, Button, LangToggle } from './ui'

export function Intro() {
  const set = useApp((s) => s.set)
  const phase = useApp((s) => s.globe.phase)
  useEffect(() => {
    globe.spin(true)
    return () => globe.spin(false)
  }, [])
  const enter = () => {
    globe.spin(false)
    set({ introDone: true })
    globe.introFlight()
  }
  return (
    <div className="pointer-events-auto absolute inset-0 z-50 flex items-center bg-black/35 px-8 md:px-24">
      <LangToggle className="absolute top-6 end-6 h-10 bg-black/40 backdrop-blur" />
      <div className="max-w-[680px] space-y-6 rise-in">
        <BrandMark full size={112} />
        <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-sm text-muted backdrop-blur">
          <span className="size-2 rounded-full bg-accent" /> University research presentation · Algeria
        </div>
        <h1 className="bg-gradient-to-r from-[#FFFFFF] to-[#9B9B9B] bg-clip-text text-5xl font-semibold text-transparent md:text-6xl">
          Follow Cevital products
          <br />
          from the quay to the shelf
        </h1>
        <p className="max-w-[680px] text-lg text-muted">
          One digital twin for the documented Cevital, NUMILOG and UNO network: simulated ERP orders, a 3D warehouse, TMS trucks on real Algerian roads and vessels discharging at Béjaïa, all on one shared clock.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="primary" onClick={enter} autoFocus>
            Enter the command center <ArrowRight size={16} />
          </Button>
          <span className="text-sm text-faint">{phase === 'booting' ? 'Loading imagery…' : 'Press Enter to begin'}</span>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-4 text-sm text-muted">
          <span>
            <span className="font-mono text-fg">4</span> NUMILOG platforms
          </span>
          <span>
            <span className="font-mono text-fg">17</span> regional centres
          </span>
          <span>
            <span className="font-mono text-fg">58</span> wilayas
          </span>
          <span>
            <span className="font-mono text-fg">3</span> connected systems: ERP, WMS, TMS
          </span>
          <span className="text-faint">Sites sourced from cevital.com and numilog.dz; operations simulated</span>
        </div>
      </div>
    </div>
  )
}
