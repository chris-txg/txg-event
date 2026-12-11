import { Card } from '@/components/ui/Card';
import { formatPricingAmount, type PartnerSubscription } from './useDashboardPricing';

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const status = { pending: 'Awaiting payment', active: 'Active', past_due: 'Payment issue', ended: 'Ended' };

export function SubscriptionHistory({ subscriptions }: { subscriptions: PartnerSubscription[] }) {
  if (!subscriptions.length) return null;

  return <Card>
    <h2 className="text-xl font-bold text-[#421827]">Recent subscriptions</h2>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm text-[#421827]">
        <thead className="border-b border-[#F4E5EA] text-[#75666D]">
          <tr>
            <th scope="col" className="py-2 pr-4">Plan</th>
            <th scope="col" className="py-2 pr-4">Plan price</th>
            <th scope="col" className="py-2 pr-4">Selected</th>
            <th scope="col" className="py-2 pr-4">Period end</th>
            <th scope="col" className="py-2 pr-4">Paid cycles</th>
            <th scope="col" className="py-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F4E5EA]">
          {subscriptions.map(subscription => <tr key={subscription.id}>
            <th scope="row" className="py-3 pr-4 font-medium">{subscription.plan_name}</th>
            <td className="whitespace-nowrap py-3 pr-4">{formatPricingAmount(subscription.price)}</td>
            <td className="whitespace-nowrap py-3 pr-4">
              <time dateTime={subscription.created_at}>{date.format(new Date(subscription.created_at))}</time>
            </td>
            <td className="whitespace-nowrap py-3 pr-4">{subscription.current_period_end
              ? <time dateTime={subscription.current_period_end}>{date.format(new Date(subscription.current_period_end))}</time>
              : '—'}</td>
            <td className="py-3 pr-4">{subscription.is_recurring ? subscription.paid_cycles : '—'}</td>
            <td className="py-3">{status[subscription.status]}{subscription.is_test && ' (test)'}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </Card>;
}
