import Payments from '../../../../../src/app/admin/payments/page';
import Classes from '../../../../../src/app/dashboard/classes/page';
import Overview from '../../../../../src/app/admin/page';
import FactoryDesigns from '@/app/admin/designs/page';
import CustomerDesigns from '@/app/dashboard/designs/page';
import { notFound } from 'next/navigation';

export default async function DeskFixture({params}) {
  const {screen}=await params;
  if (['admin','teacher','dashboard'].includes(screen)) return <h1>{screen} workspace</h1>;
  if (screen==='review') return <Payments/>;
  if (screen==='registrations') return <Classes/>;
  if (screen==='overview') return <Overview/>;
  if (screen==='factory') return <FactoryDesigns/>;
  if (screen==='buyer-designs') return <CustomerDesigns/>;
  notFound();
}
