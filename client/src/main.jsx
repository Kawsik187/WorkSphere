import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'sonner'
import { Provider } from './context/Account'
import App from './App'
import '@fontsource-variable/inter'
import './styles/index.css'
const client = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <Provider>
          <App />
          <Toaster richColors />
        </Provider>
      </MotionConfig>
    </QueryClientProvider>
  </BrowserRouter>,
)
