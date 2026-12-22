export type ComponentType =
  | 'resistor' | 'led' | 'diode' | 'capacitor-electrolytic' | 'capacitor-ceramic'
  | 'battery-9v' | 'battery-aa' | 'pushbutton' | 'potentiometer' | 'slide-switch'
  | 'arduino-uno' | 'arduino-nano' | 'chip-dip' | 'transistor' | 'relay' | 'buzzer'
  | 'dc-motor' | 'servo' | 'ultrasonic' | 'lcd1602' | 'seven-segment'
  | 'ldr' | 'rgb-led' | 'mosfet-module' | 'piezo-disc' | 'ds18b20' | 'protoboard'
  | 'generic';

export interface CircuitComponent {
  id: string;
  type: ComponentType;
  name: string;
  value: string;
  ohms?: number;
  volts?: number;
  vf?: number;
  confidence?: 'alta' | 'media' | 'baja';
}

export interface CircuitConnection {
  id: string;
  from: string; // "R1.A"
  to: string;   // "D1.+"
  color?: string;
}

export interface CircuitSpec {
  title: string;
  components: CircuitComponent[];
  connections: CircuitConnection[];
  unknowns: string[];
  notes: string[];
}

export interface ComponentResult {
  id: string;
  voltage: number; // V en A - V en B (o + - -)
  current: number; // A, dirección de referencia del componente
  power: number;   // W absorbidos (fuentes: entregados si es negativa la absorción)
  calculable: boolean;
  note?: string;
}

export interface SolveResult {
  results: Record<string, ComponentResult>;
  totalCurrent: number | null;
  totalPower: number | null;
  equivalentOhms: number | null;
  sourceVolts: number | null;
  warnings: string[];
  nodeVoltages: Record<string, number>;
  ok: boolean;
}
