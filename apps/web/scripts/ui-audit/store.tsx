// Isolated visual-review fixture. Only loaded by the explicit audit Vite config.
import type {PropsWithChildren} from 'react'
// Audit-only query option for reviewing the public navigation and sign-in screens.
const guest = new URLSearchParams(window.location.search).get('auditGuest') === '1'
export function AppStoreProvider({children}:PropsWithChildren){return children}
export function useAppStore(){return {session:guest?null:{user:{id:'audit-owner'}},profile:guest?null:{first_name:'Alex',last_name:'',location:'Melbourne',time_zone:'Australia/Sydney',use_cases:[],integrations:[],active_mode:'individual',account_mode:'both'},businessProfile:null,loading:false,signOut:async()=>{},setActiveMode:async()=>{}}}
