import { isTauri } from '@tauri-apps/api/core'

export const macTitlebar = import.meta.env.TAURI_ENV_PLATFORM === 'darwin' && isTauri()
