The GCV server is implemented as a collection of [microservices](https://github.com/legumeinfo/microservices).
The microservices that GCV specifically relies on implement both [gRPC](https://grpc.io/) and REST APIs.
Specifically, each microservice implements its own API.
Use the following links to learn more:

* [A description of how microservices use protocol buffers for gRPC](https://github.com/legumeinfo/microservices/wiki/Protocol-Buffers)
* [An example NPM package that fetches the GCV protocol buffers and generates client stubs in JavaScript with TypeScript types](https://github.com/legumeinfo/gcv/tree/main/dep/legumeinfo-microservices)

Currently client code that uses the microservices' REST APIs must be written by hand; see the [GCV Angular services](https://github.com/legumeinfo/gcv/tree/main/src/app/gene/services) for examples.
In the future we plan to provide [OpenAPI](https://www.openapis.org/) files describing these APIs.
