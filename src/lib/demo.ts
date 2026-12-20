import type { CircuitSpec } from '../types';

export const demoCircuit: CircuitSpec = {
  title: 'Práctica 1 · LED con pulsador (Arduino 5V)',
  components: [
    { id: 'U1', type: 'arduino-uno', name: 'Arduino Uno', value: '5V', volts: 5 },
    { id: 'SW1', type: 'pushbutton', name: 'Pulsador', value: 'Pulsador' },
    { id: 'R1', type: 'resistor', name: 'Resistencia', value: '220 Ω', ohms: 220 },
    { id: 'D1', type: 'led', name: 'LED rojo', value: 'Rojo', vf: 2 },
  ],
  connections: [
    { id: 'W1', from: 'U1.5V', to: 'SW1.A', color: 'rojo' },
    { id: 'W2', from: 'SW1.B', to: 'R1.A', color: 'amarillo' },
    { id: 'W3', from: 'R1.B', to: 'D1.+', color: 'naranja' },
    { id: 'W4', from: 'D1.-', to: 'U1.GND', color: 'negro' },
  ],
  unknowns: [],
  notes: ['Circuito ejemplo en serie: la corriente es la misma en todos los componentes.'],
};
