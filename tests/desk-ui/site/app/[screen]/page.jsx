import Payments from '../../../../../src/app/admin/payments/page';
import Classes from '../../../../../src/app/dashboard/classes/page';
import Overview from '../../../../../src/app/admin/page';
import { notFound } from 'next/navigation';

export default async function DeskFixture({params}) {
  const {screen}=await params;
  if (screen==='review') return <Payments/>;
  if (screen==='registrations') return <Classes/>;
  if (screen==='overview') return <Overview/>;
  notFound();
}
