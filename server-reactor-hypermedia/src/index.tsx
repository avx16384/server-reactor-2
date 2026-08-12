import { string as stringSource, type WriterNode } from 'server-reactor'
import type { HypermediaObject } from 'hypermedia'
import { stringifyHypermedia } from 'hypermedia'

export {
  HmLazy,
  HmLocal,
  HmObject,
  HmRemote,
  createSourceRequest,
  fetchHypermediaObject,
  fetchHypermediaSource,
  getSourceRequest,
  hyper,
  lazy,
  local,
  normalizeSource,
  object,
  remote,
  source,
  parseHypermedia,
  stringifyHypermedia,
} from 'hypermedia'
export type {
  HmLocalProps,
  HmObjectProps,
  HmRemoteProps,
  HypermediaChildren,
  HypermediaDirectObject,
  HypermediaIndirectObject,
  HypermediaJson,
  HypermediaLocalLeaf,
  HypermediaMethod,
  HypermediaMidObject,
  HypermediaObject,
  HypermediaRemoteLeaf,
  HypermediaSource,
  HypermediaSourceFetch,
  HypermediaSourceRequest,
  HypermediaSourceResponse,
} from 'hypermedia'

export function Hypermedia({ object, pretty }: {
  object: HypermediaObject
  pretty?: boolean
}): WriterNode {
  return (
    <ensure-response type="application/hypermedia+json; charset=utf-8">
      <stream source={stringSource(stringifyHypermedia(object, pretty ? 2 : undefined))} />
    </ensure-response>
  )
}

export function hypermediaResponse(object: HypermediaObject, pretty?: boolean): WriterNode {
  return <Hypermedia object={object} pretty={pretty} />
}
