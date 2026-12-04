import { Outlet } from 'react-router-dom';
import AccountSidebar from '../../components/AccountSidebar';

export default function ProfileLayout() {
  return (
    <div className="flex flex-col md:flex-row gap-6 items-start">
      <AccountSidebar />
      <div className="flex-1 min-w-0 w-full">
        <Outlet />
      </div>
    </div>
  );
}