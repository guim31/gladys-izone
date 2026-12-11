# iZone

Esta integración conecta Gladys a una climatización por conductos
**iZone** (control por zonas y control de la unidad, fabricada por Airstream
Components en Australia) mediante su **puente iZone**, en su red local: sin
nube, sin cuenta.

> **Developed without the hardware: feedback welcome.** Desarrollada sin el
> equipo: sus comentarios son bienvenidos. Sigue el documento de la interfaz
> Ethernet iZone y la API local que usa la integración de Home Assistant
> (python-izone), y se ha probado contra una simulación fiel de un puente
> (las dos generaciones de API, búsqueda UDP, cortes). Cuéntenos cómo
> funciona con el suyo en
> [GitHub](https://github.com/guim31/gladys-izone/issues).

Sin relación con iZone ni Airstream Components.

## Lo que obtiene

### El climatizador

Un dispositivo para el sistema (`iZone 000012345`, el identificador del
puente):

- **Encendido/apagado**;
- **Modo**: Auto, Frío, Calor, Deshumidificación, Ventilación;
- **Consigna**: la temperatura objetivo de la unidad, en pasos de 0,5 °C
  (de 15 a 30 °C, o los límites del bloqueo eco);
- **Velocidad del ventilador**: Baja, Media, Alta, Máxima o Auto, según lo
  que ofrezca su sistema;
- **Temperatura del aire de retorno** y **Temperatura de impulsión**: el
  aire que vuelve a la unidad y el que esta sopla en los conductos;
- **Alertas**: las alertas activas en texto claro, o «Ninguna alerta».

En muchos sistemas la unidad sigue la temperatura de una zona (la pantalla
táctil la muestra como zona de control): la consigna mostrada en la unidad
es entonces la de esa zona, y se cambia en la zona. Cambiarla en la unidad
muestra un mensaje con el nombre de la zona.

### Las zonas

Un dispositivo por zona, con el nombre de la zona (`Salón (iZone)`):

- **Modo de la zona**: **Abierta**, **Cerrada** o **Auto (temperatura)**:
  la compuerta de la zona está abierta, cerrada o regulada a la consigna de
  la zona. Una zona sin sonda de temperatura (zona abrir/cerrar o zona
  constante) solo puede estar Abierta o Cerrada;
- **Consigna** y **Temperatura**: para una zona con control de temperatura.

Las alertas son **Filtro por limpiar** (el aviso de filtro del sistema),
**Avería de la unidad** (con el código de avería que da la unidad) y
**Puente sin respuesta** (tres lecturas seguidas fallidas).

## Requisitos

- Un sistema iZone con un puente iZone (el módulo «CB») conectado a su red.
  Es mejor una dirección IP fija (una reserva DHCP en su router).
- Gladys 5.2 o posterior.

## Configuración

1. Instale la integración: **Integraciones → Instalar desde GitHub**,
   dirección `https://github.com/guim31/gladys-izone`.
2. **Dirección IP del puente**: déjela vacía y Gladys buscará el puente en
   su red (la petición que envía la aplicación iZone, a través del núcleo de
   Gladys). Si no encuentra nada, introduzca la dirección: su router la
   muestra, y la pantalla táctil también en sus ajustes de red.
3. **Intervalo de actualización**: frecuencia de lectura del puente,
   30 segundos por defecto.
4. **Permitir que Gladys controle la climatización**: activado por defecto.
   Desactivado, Gladys solo lee.
5. **Idioma de los nombres**: el idioma de los nombres de las funciones, de
   las opciones y de los textos de alerta (francés por defecto). Los nombres
   se asignan al añadir un dispositivo: cámbielo antes de añadirlos.
6. Guarde y añada el sistema y las zonas que desee desde la pestaña
   **Descubrimiento**.

## Acciones

- **Comprobar la conexión**: lee el puente ahora (buscándolo de nuevo si la
  dirección está vacía) e indica sus zonas, su generación de API y sus
  alertas.

Las órdenes se aplican al instante; el puente se vuelve a leer tres segundos
después para mostrar lo que el sistema ha aplicado.

## Escenas

La integración añade sus propias tarjetas al editor de escenas, en la
categoría **Integraciones**:

- **Alerta del sistema iZone** (disparador): una nueva alerta, una vez por
  alerta. Elija los tipos de alertas, o déjelo vacío para todas. Las
  acciones siguientes pueden usar `{{triggerEvent.data.message}}` (un
  mensaje listo), `{{triggerEvent.data.kind}}` (`filter`, `ac_error`,
  `unreachable`) y `{{triggerEvent.data.code}}` (el código de avería). Las
  alertas ya presentes al arrancar la integración se muestran en el
  dispositivo del sistema, sin disparar.
- **Cambiar el modo de todas las zonas** (acción): todas las zonas
  Abierta, Cerrada o Auto (temperatura) de una vez: todas cerradas al salir,
  todas en Auto al volver. Auto deja como están las zonas sin control de
  temperatura. Devuelve el número de zonas afectadas.

Encendido, modo, consigna y ventilador de la unidad, y modo y consigna de
una zona, son las acciones habituales «Controlar un dispositivo» de Gladys.
Toda orden necesita **Permitir que Gladys controle la climatización**.

## Panel

Añada el widget **Zonas iZone**: la unidad en la primera línea (modo,
temperatura del aire de retorno → consigna, ventilador), luego cada zona
con su temperatura, su consigna y su modo; luego las alertas activas. A
partir de diez zonas, la última línea cuenta las demás.

- **Mostrar las alertas**: activado por defecto.
- **Mostrar el botón de encendido**: activado por defecto, enciende o apaga
  la unidad.
- **Mostrar los botones para todas las zonas**: desactivado por defecto.
  Tres botones ponen todas las zonas Abiertas, Cerradas o en Auto; la
  opción actual lleva una marca.

Los botones solo aparecen si el control está permitido.

## Límites

- La búsqueda pasa por el núcleo de Gladys (Gladys 5.2 o posterior). Si su
  puente responde a un puerto fijo en lugar de al emisor, no vuelve nada:
  introduzca su dirección.
- El puente también anuncia sus cambios por difusión UDP: la integración no
  puede oírlos desde su contenedor, y lee el puente al intervalo elegido.
- No se gestionan: temporizador de sueño, favoritos y programas, Free Air
  (mostrado por Home Assistant como preajuste eco), caudales de aire mínimo
  y máximo de las zonas, el medidor de energía iZone.
- Un puente reciente habla la API «V2», uno más antiguo la API «V1»: ambas
  se admiten y se eligen automáticamente. Los códigos de la V2 provienen de
  la documentación del fabricante y de python-izone, sin un puente que los
  confirme aquí.

## Solución de problemas

- «No se ha encontrado ningún puente iZone en la red»: introduzca su
  dirección en la configuración. Compruébela abriendo
  `http://<dirección>/SystemSettings` en un navegador de la misma red: un
  puente antiguo muestra un documento JSON (uno reciente puede no responder
  nada ahí, es normal).
- «El puente iZone no responde»: compruebe su dirección IP y su cable de
  red.
- «El sistema iZone ha rechazado la orden»: quizá el sistema esté bloqueado
  en la pantalla táctil, o la unidad no admita esa orden (algunas solo
  aceptan encendido/apagado).
- Los registros de la integración están en **Integraciones → iZone →
  Registros**; `LOG_LEVEL=debug` muestra cada lectura.

## Créditos

Basada en el documento de la interfaz Ethernet iZone (AC-DOC-1401-11) y en
el trabajo de la
[integración de Home Assistant](https://www.home-assistant.io/integrations/izone/)
(Apache 2.0) y de la biblioteca
[python-izone](https://github.com/Swamp-Ig/pizone) de Swamp-Ig (GPL-3.0,
leída para el protocolo, sin código copiado).
