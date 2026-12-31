import type {
  BatteryStatus,
  BehaviorConfig,
  Combo,
  ConnectionStatus,
  DeviceCapabilities,
  DeviceInfo,
  EncoderAction,
  Fork,
  KeyAction,
  LayoutInfo,
  LedIndicator,
  LockStatus,
  MacroOp,
  Morse,
  PeripheralStatus,
  ProtocolVersion,
  SleepState,
  StickyProfile,
} from '../../rynk'
import type { KeyboardError } from './errors'

export type NumericBehaviorField = {
  [K in keyof BehaviorConfig]: BehaviorConfig[K] extends number ? K : never
}[keyof BehaviorConfig]

export type ConnectionPhase = 'connecting' | 'waiting' | 'connected' | 'demo' | 'disconnected' | 'error'

export interface ConnectionState {
  phase: ConnectionPhase
  label: string
  cause?: KeyboardError
}

export interface KeyboardDevice {
  capabilities: DeviceCapabilities
  info: DeviceInfo
  version: ProtocolVersion
  layout: LayoutInfo
}

export interface KeyboardConfig {
  // Shared key group entries held by auto mouse layers, which Rynk cannot read or edit yet.
  keyGroupReserved: number
  behavior: BehaviorConfig
  combos: Combo[]
  defaultLayer: number
  encoders: EncoderAction[][]
  forks: Fork[]
  keymap: KeyAction[][][]
  macros: MacroOp[][]
  morses: Morse[]
  stickyDefault: StickyProfile
  stickyProfiles: StickyProfile[]
}

export interface KeyboardStatus {
  batteryStatus: BatteryStatus
  connectionStatus: ConnectionStatus
  currentLayer: number
  ledIndicator: LedIndicator
  lockStatus: LockStatus
  peripheralStatus: PeripheralStatus[]
  sleepState: SleepState
  wpm: number
}

export interface KeyboardStore {
  config: KeyboardConfig | null
  connection: ConnectionState | null
  device: KeyboardDevice | null
  status: KeyboardStatus | null
}
