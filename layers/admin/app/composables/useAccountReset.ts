import { holdAccount, runAccountResets } from '../utils/account-state'
import { clearRecordLists } from '../utils/record-lists'
import { useAdminSearch } from './useAdminSearch'
import { useAccountChange } from './useAccountChange'
import { clearBulkJobs } from './useBulkJobs'
import { clearInboxState } from './useInbox'
import { clearInsightsState } from './useInsights'
import { useReauth } from './useReauth'
import { useSchema } from './useSchema'
import { clearSystemAttention } from './systemAttentionState'
import { useToast } from './useToast'
import { clearTransferTracker } from './useTransferTracker'

/** Changes with every reset, for mounted components that hold data of the account themselves. */
export function useAccountEpoch() {
  return useState<number>('kestrel-account-epoch', () => 0)
}

/** Empties everything the page holds of the signed-in account. */
export function useAccountReset(): () => void {
  const schema = useSchema()
  const search = useAdminSearch()
  const epoch = useAccountEpoch()
  const change = useAccountChange()
  return () => {
    holdAccount(null)
    schema.clear()
    clearInsightsState()
    clearInboxState()
    clearRecordLists()
    clearSystemAttention()
    clearTransferTracker()
    clearBulkJobs()
    runAccountResets()
    change.clear()
    useToast().clear()
    useReauth().settle(false)
    search.hide()
    epoch.value++
  }
}
