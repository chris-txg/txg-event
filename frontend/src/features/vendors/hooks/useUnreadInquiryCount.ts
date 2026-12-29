import { useQuery } from '@tanstack/react-query';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';

export function useUnreadInquiryCount(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ['vendor-inquiries-new-count', userId],
    queryFn: async ({ signal }) => {
      const result = await vendorClientService.getInquiries({ unread: true, signal });
      if (!result.ok || !result.data) throw new Error('Unable to load unread inquiries.');
      return Array.isArray(result.data) ? result.data.length : result.data.count;
    },
    enabled: enabled && Boolean(userId),
    refetchOnMount: 'always',
    staleTime: 30_000,
  });
}
