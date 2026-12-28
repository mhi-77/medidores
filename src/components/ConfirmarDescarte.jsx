import { nombreMes } from '../servicios/fechas'
import { conMiles } from '../servicios/valores'
import Confirmar from './Confirmar'

// Lecturas que quedaron en el celular porque el servidor no las aceptó: casi siempre, porque
// el período se cerró antes de enviarlas.
export default function ConfirmarDescarte({ lecturas, onDescartar, onCancelar }) {
  const una = lecturas.length === 1
  return (
    <Confirmar titulo={una ? '¿Descartar 1 lectura?' : `¿Descartar ${lecturas.length} lecturas?`} aceptar="Descartar" peligro onAceptar={onDescartar} onCancelar={onCancelar}>
      <ul className="descarte">
        {lecturas.map((i) => (
          <li key={i.clave}><span><strong>Lote {i.lote}</strong> · {nombreMes(i.mes)}</span><strong>{i.borrar ? 'borrada' : conMiles(i.valor)}</strong></li>
        ))}
      </ul>
      <p>{una ? 'Se borra de este celular y no se puede recuperar.' : 'Se borran de este celular y no se pueden recuperar.'}</p>
    </Confirmar>
  )
}
