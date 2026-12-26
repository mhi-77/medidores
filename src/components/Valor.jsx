import { conMiles, estaCorregida, valorFinal } from '../servicios/valores'

// El valor que vale y, si la administración lo corrigió en su planilla, el cargado tachado antes.
export default function Valor({ medidor }) {
  return (
    <>
      <span className="junto">
        {estaCorregida(medidor) && <><s title="Lo que se cargó en la app">{conMiles(medidor.lectura.valor)}</s> </>}
        {conMiles(valorFinal(medidor)) ?? '—'}
      </span>
      {!medidor.lectura && valorFinal(medidor) !== null && <small>de la planilla</small>}
    </>
  )
}
