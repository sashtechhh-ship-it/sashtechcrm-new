'use client';
import type {ReactNode} from 'react';
import {PermissionGate} from './dashboard-context';
import type {Action,ModuleKey} from '@/lib/permissions';
/** Kept for existing layouts: now checks a specific permission. */
export function AdminGate({children,module='websites',action='manage'}:{children:ReactNode;module?:ModuleKey;action?:Action}){return <PermissionGate module={module} action={action}>{children}</PermissionGate>;}
