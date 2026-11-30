'use client'
import {useState,type ReactNode} from 'react'
export default function DashboardTools({title,children}:{title:string;children:ReactNode}){
 const [open,setOpen]=useState(false)
 return <details className="adTools" onToggle={e=>setOpen(e.currentTarget.open)}><summary>{title}</summary>{open&&children}</details>
}
