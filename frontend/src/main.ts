import { createApp } from 'vue'

import App from './App.vue'
import { installRouter } from './router'
import './styles/global.css'

const app = createApp(App)
app.mount('#app')
installRouter()
