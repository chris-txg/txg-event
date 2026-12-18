import { useQuery } from '@tanstack/react-query';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';

export function useUnreadInquiryCount(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ['vendor-inquiries-new-count', userId],
    queryFn: async () => {
      const result = await vendorClientService.getInquiries({ unread: true });
      if (!result.ok || !result.data) throw new Error('Unable to load unread inquiries.');
      return Array.isArray(result.data) ? result.data.length : result.data.count;
    },
    enabled: enabled && Boolean(userId),
    refetchOnMount: 'always',
    refetchInterval: 30_000,
    staleTime: 30_000,
  });
}
