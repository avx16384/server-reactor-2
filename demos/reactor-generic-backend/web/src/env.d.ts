import type { DebugMcpInvokePayload, DebugMcpInvokeResult, DebugRuntimeApi } from '../packages/debug-layer/src';

export {};

declare global {
	interface Window {
		__DEBUG_RUNTIME__?: DebugRuntimeApi;
		__DEBUG_MCP_BRIDGE__?: {
			invoke: (payload: DebugMcpInvokePayload) => Promise<DebugMcpInvokeResult>;
			query: DebugRuntimeApi['query'];
			version: string;
		};
		__DEBUG_HUMAN_PANEL__?: {
			show: () => void;
			hide: () => void;
		};
	}
}
