# Diseño: expediente del jugador

Guía de trabajo para la ficha y referencia para sus próximas iteraciones. El alcance es el expediente del jugador, no una renovación global del sitio.

## Dirección

Un archivo de investigación editorial: oscuro, sobrio y preciso, con la identidad visual de MostWanted. La información debe dominar sobre los efectos. Evitar sellos ficticios, indicadores decorativos que parezcan datos reales y repeticiones de títulos obvios.

### Jerarquía

1. **Identidad:** nombre, avatares actuales, RID y acceso al perfil. El nombre es el punto focal; los retratos forman un conjunto compacto a la izquierda de la información en escritorio y antes de ella en móvil.
2. **Acciones:** registrar reporte, ver reportes e investigar datos. Distinguir la acción principal sin hacer que las secundarias desaparezcan. Mantenerlas reconocibles cuando se desplieguen contenidos.
3. **Contexto:** crew actual, alias y crews donde participó. Diferenciar claramente datos actuales de registros históricos. Presentar las crews registradas en una grilla adaptable y compacta, conservando los detalles disponibles.
4. **Análisis HEX:** sección legible a ancho completo, sin espacio vacío reservado para paneles ausentes y sin presentar conclusiones como hechos verificados.
5. **Verificación comunitaria:** indicador compacto, con etiquetas y cantidades claras; no debe competir con la identidad ni el análisis.

Los reportes y la investigación estadística empiezan cerrados. Un reporte muestra sus propios datos registrados, no los actuales del perfil; no mostrar motivos ni inventar categorías o valores ausentes en la tarjeta.

### Sistema visual

- Reutilizar los tokens y fuentes existentes de `styles/variables.css`, `styles/Cyberpunk.css` y `styles/PlayerFile.css`. Usar superficies oscuras, texto claro y rojo como acento deliberado, no como decoración en cada bloque.
- Unificar alineaciones, separaciones y bordes; priorizar agrupación y espacio antes que agregar contenedores. Usar una escala coherente de 4, 8, 12, 16, 24 y 32 px cuando resulte adecuada.
- Diferenciar títulos, datos y metadatos por tamaño, peso y contraste. Mantener texto corrido cómodo de leer; no depender solo del color para comunicar estado.
- En escritorio, aprovechar el ancho con grillas adaptables; en móvil, apilar en orden lógico sin desbordamiento horizontal. La disposición visual y el orden de teclado deben coincidir.
- Usar controles existentes, estados de foco visibles, objetivos táctiles de al menos 44 × 44 px y textos en español con voseo. Respetar `prefers-reduced-motion` y evitar animaciones que entorpezcan la lectura.
- Para datos ausentes, omitir campos no disponibles; mostrar un estado compacto solo cuando sea necesario explicar una sección vacía. Conservar errores, reintentos, carga y accesibilidad.

## Megaprompt para rediseñar

> Actuá como diseñador de producto y desarrollador frontend senior. Rediseñá el expediente del jugador de MostWanted como una herramienta de investigación clara, no como una acumulación de tarjetas o una interfaz genérica. Antes de modificar, inspeccioná la ficha existente, sus estilos y sus estados reales; conservá la identidad visual y las funciones ya implementadas.
>
> Organizá la pantalla siguiendo la jerarquía de esta guía: identidad y avatares actuales, acciones, contexto actual e histórico, análisis HEX a ancho completo y verificación comunitaria compacta. Eliminá etiquetas redundantes y espacios reservados sin contenido. Mantené los retratos próximos entre sí y las crews históricas en una grilla; no confundas su historial con pertenencia actual.
>
> Diseñá una composición deliberada con una grilla, alineaciones y una escala de espaciado coherentes. Reservá la mayor fuerza visual para el nombre y la acción principal; utilizá tipografía, contraste y espaciado para ordenar el resto. Reducí líneas, fondos y acentos que compitan entre sí. Mostrá correctamente nombres largos, una o varias crews, ausencia de datos y hasta dos avatares; mantené el avatar de respaldo cuando corresponda.
>
> Conservá el acceso al perfil de Social Club, fechas y fuentes disponibles, ampliación de avatares, reintentos, permisos de edición y registro de reportes. Los reportes permanecen cerrados hasta que se soliciten, con filtros, paginación y acceso al detalle por teclado. Sus tarjetas usan los datos registrados en cada reporte, sin motivos ni información inventada. La investigación estadística solo realiza solicitudes al abrirse y las cancela al cerrarse. No restaures «Estado del caso» ni avatares históricos en la ficha.
>
> Asegurá que las acciones sigan fáciles de encontrar con uno o ambos paneles abiertos, sin alterar el orden lógico del foco. No ocultes advertencias ni errores para simplificar el diseño. Respetá accesibilidad, contraste, foco visible, movimiento reducido y navegación por teclado. En móvil no debe haber desplazamiento horizontal ni controles recortados.
>
> No agregues dependencias, animaciones complejas ni elementos globales fuera del alcance sin necesidad. Validá con datos ficticios representativos y con el navegador en escritorio y móvil: dos avatares, uno fallido y ninguno; RID ausente; nombres largos; crew actual y varias crews históricas; reportes con y sin campos opcionales; carga y errores. Comprobá filtros, paginación, apertura y cierre de ambos paneles, navegación con teclado y solicitudes bajo demanda. Ejecutá las pruebas y el build relevantes, actualizá la documentación relacionada e informá claramente qué quedó implementado y qué sigue pendiente.
