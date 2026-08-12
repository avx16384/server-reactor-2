import './uno.css';
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import { DebugPlugin } from '../packages/debug-layer/src';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(DebugPlugin, {
	pinia,
	appName: 'generic-backend-web',
	enabled: true,
	bridgeName: '__DEBUG_MCP_BRIDGE__',
	panel: {
		enabled: true,
		startCollapsed: true,
		title: 'Debug 控制面板（人工）',
	},
});
app.use(router);
app.mount('#app');
