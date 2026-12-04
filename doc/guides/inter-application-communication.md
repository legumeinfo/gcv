The GCV can communicate with other applications via a simple messaging mechanism. Currently this is implemented via the [Broadcast Channel API](https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API). Taking the [smart endpoints and dumb pipes](https://martinfowler.com/articles/microservices.html#SmartEndpointsAndDumbPipes) approach, the Broadcast Channel API is used simply as a pipe to pass messages between GCV and other applications; it could be easily replaced by a different API or used in tandem with another. The messages themselves (described below) are designed to be application agnostic and as succinct as possible. In other words, we want to communicate via _minimum viable messages_ - messages that contain as little information as possible while being semantically rich enough to enable interesting interactions.

**Broadcast Channel API**
---
The Broadcast Channel API implements a simple publish-subscribe interface. Note, the API specification currently isn't implemented by all browsers, so it's advisable to use [a polyfill](https://gist.github.com/inexorabletash/52f437d1451d12145264) for cross-browser support.

You can subscribe to a channel as follows:
```javascript
var bc = new BroadcastChannel('GCV');
```
Here, the "GCV" channel is being subscribed to. By default, GCV does not subscribe to a channel (no inter-application communication). To enable inter-application communication, a channel must be specified. See [Client Configuration](client-configuration.md) for details.

Messages can then be sent as follows:
``` javascript
bc.postMessage('Hello, inter-app communication.');
```
Messages can be any object that is (de)serializable via the [JSON object](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON).

Messages can be received as follows:
```javascript
bc.onmessage = function (ev) { console.log(ev.data); }
```
where `ev` is a [message event](https://developer.mozilla.org/en-US/docs/Web/Events/message) and `ev.data` is the actual content that was sent.

**Minimum Viable Messages**
----
The messages GCV currently implements conform to the following schema:
```javascript
{
  type: "select" | "deselect",
  targets: {
    organism?: String,  // an organism identifier of the form "<genus> <species>"
    chromosome?: String,  // a chromosome identifier
    genes?: String[],  // an array of gene identifiers
    family?: String,  // a gene family identifier
    extent?: Integer[2],  // a length 2 array representing a genomic interval
    block?: {  // an object representing a pairwise synteny block
      source: {
        chromosome: String,
        locus: Integer[2]
      },
      reference: {
        chromosome: String,
        locus: Integer[2]
      },
      orientation: "+" | "-"
    }
  }
}
```
Each message can specify one or more of the targets attributes. The catch is that each "select" event must be followed by a "deselect" event and each "deselect" event must be preceded by a "select" event. The targets attributes of the corresponding select and deselect events must be the same.

Finally, note that this API is under development and is subject to changes.