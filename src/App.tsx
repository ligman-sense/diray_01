import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { getSettings } from './data/db'
import { defaults } from './data/types'
import { Shell } from './features/Shell'
const Guide=lazy(()=>import('./design/Guide'))
export default function App(){
  const settings=useLiveQuery(getSettings,[],defaults)
  useEffect(()=>{
    const system=matchMedia('(prefers-color-scheme: dark)')
    const update=()=>{document.documentElement.dataset.theme=settings.theme==='system'?(system.matches?'dark':'light'):settings.theme;document.documentElement.dataset.accent=settings.accent}
    update();system.addEventListener('change',update);return()=>system.removeEventListener('change',update)
  },[settings.theme,settings.accent])
  return <Shell><Suspense fallback={<div className="page"><div className="skeleton" aria-label="Loading"/></div>}><Routes><Route path="/design" element={<Guide/>}/><Route path="*" element={<main className="page"><h1 className="page-title">Journal</h1></main>}/></Routes></Suspense></Shell>
}
