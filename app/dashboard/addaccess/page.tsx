import {redirect} from 'next/navigation';
// Client access was retired in Phase 1; team members are managed under Settings → Users.
export default function Page(){redirect('/dashboard/users');}
