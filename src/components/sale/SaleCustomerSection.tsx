import { useEffect, useState } from 'react';
import { Gift, UserPlus } from 'lucide-react';
import { customerService } from '../../services/pos.service';
import { CustomerSearch } from '../ui/CustomerSearch';
import { useGlobalSettings } from '../../contexts/SettingsContext';
import { Kbd, PanelSection } from '../pos/PosKit';
import type { Customer, CustomerLoyalty } from '../../types/pos';

interface SaleCustomerSectionProps {
  customer: Customer | null;
  setCustomer: (c: Customer | null) => void;
  customerInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenNewCustomer: () => void;
}

export function SaleCustomerSection({
  customer,
  setCustomer,
  customerInputRef,
  onOpenNewCustomer,
}: SaleCustomerSectionProps) {
  // Creating a customer is the Customers module, and the API enforces that too.
  // Without the permission the button would only ever produce a 403.
  const { hasPermission } = useGlobalSettings();
  const canCreateCustomer = hasPermission('customers', 'edit');

  const [loyalty, setLoyalty] = useState<CustomerLoyalty | null>(null);
  useEffect(() => {
    setLoyalty(null);
    if (!customer) return;
    let cancelled = false;
    customerService.loyalty(customer.id).then(l => { if (!cancelled) setLoyalty(l); }).catch(() => { });
    return () => { cancelled = true; };
  }, [customer?.id]);
  const readyReward = loyalty?.rewards.find(r => r.status === 'ACTIVE');

  return (
    <PanelSection
      title="Customer"
      hint={<Kbd>F10</Kbd>}
      action={
        canCreateCustomer && (
          <button
            type="button"
            onClick={onOpenNewCustomer}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400"
          >
            <UserPlus size={12} /> New <Kbd className="ml-0.5">F11</Kbd>
          </button>
        )
      }
    >
      <CustomerSearch
        value={customer}
        onSelect={setCustomer}
        inputRef={customerInputRef}
        onCreateNew={canCreateCustomer ? onOpenNewCustomer : undefined}
      />
      {!customer && <p className="mt-1.5 text-[11px] text-gray-400">Walk-in sale. Select a customer to sell on credit.</p>}
      {customer && loyalty?.enabled && (
        <div className="mt-1.5 text-[11px] space-y-0.5">
          <p className="text-gray-500 dark:text-gray-400">
            {loyalty.visits} visit{loyalty.visits === 1 ? '' : 's'} · {loyalty.progressText}
          </p>
          {readyReward && (
            <p className="flex items-center gap-1 text-green-700 dark:text-green-400 font-medium">
              <Gift size={11} /> Reward ready: {readyReward.code}, till {new Date(readyReward.endDate).toLocaleDateString('en-GB')} (applies by itself)
            </p>
          )}
        </div>
      )}
    </PanelSection>
  );
}
