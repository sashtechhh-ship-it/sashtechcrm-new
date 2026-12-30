import type {ReactNode} from 'react';
import {PermissionGate} from '@/components/dashboard/dashboard-context';
import {SettingsFrame} from '@/components/dashboard/settings-nav';
export default function TeamsLayout({children}:{children:ReactNode}){return <SettingsFrame><PermissionGate module="users" action="view">{children}</PermissionGate></SettingsFrame>;}
