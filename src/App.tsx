import { QueryClientProvider } from '@tanstack/react-query'
import { BookingPage } from './features/booking/BookingPage'
import { queryClient } from './queryClient'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BookingPage />
    </QueryClientProvider>
  )
}

export default App
