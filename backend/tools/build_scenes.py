"""Writes app/content/scenes.json: one 3D scene per lesson, told in a few steps.
Edit the data below and re-run:  python -m tools.build_scenes

A scene is a set of things placed on a floor grid, and steps. Each step is
(path of node ids that messages travel along, caption, optionally the ids that are broken in this step).
Use "|" in a path to show two separate journeys at once."""
import json
from pathlib import Path

KINDS = {"user", "phone", "server", "db", "cache", "lb", "queue", "cdn", "gate", "worker", "screen", "store", "cloud", "doc", "box", "lock"}

SCENES = {}


def scene(lesson, nodes, *steps):
    ns = []
    for spec in nodes.split(";"):
        nid, kind, label, x, z = [p.strip() for p in spec.split(",")]
        ns.append({"id": nid, "kind": kind, "label": label, "x": float(x), "z": float(z)})
    out = []
    for s in steps:
        path, text, down = s[0], s[1], (s[2] if len(s) > 2 else "")
        out.append({"paths": [p.split() for p in path.split("|") if p.strip()], "text": text, "down": down.split()})
    SCENES[lesson] = {"nodes": ns, "steps": out}


def story(lesson, about, *steps):
    """Adds the detailed telling to a scene: what each part is, and for every step the messages in order.

    about: {node id: (what it is, an everyday comparison)}
    each step: a list of (from, to, tag on the message, words the sender says first or "", is it a reply)
    """
    s = SCENES[lesson]
    for n in s["nodes"]:
        n["about"] = {"what": about[n["id"]][0], "like": about[n["id"]][1]}
    assert len(steps) == len(s["steps"]), lesson
    for step, msgs in zip(s["steps"], steps):
        step["msgs"] = [{"from": m[0], "to": m[1], "tag": m[2], "say": m[3], "reply": len(m) > 4 and m[4]} for m in msgs]


# ---------------- fundamentals
scene("journey", "u,user,You,0,1; n,cloud,DNS,1,0; l,lb,Load balancer,2,1; s,server,App server,3,1; d,db,Database,4,1",
      ("u n u", "The browser asks DNS for the address behind the name."),
      ("u l s", "It opens a secure connection and sends the request, which the load balancer passes to a server."),
      ("s d s", "The server reads what it needs from the database."),
      ("s l u", "The response travels back and the browser draws the page."))
scene("net", "c,phone,Client,0,1; r,box,Router,1.5,1; s,server,Server,3,1",
      ("c r s r c", "TCP handshake: SYN, SYN-ACK, ACK. One round trip before any data."),
      ("c r s r c", "TLS then agrees encryption keys, adding about one more round trip."),
      ("s r c", "Data flows. TCP starts slowly and speeds up as packets are acknowledged."),
      ("c r s", "UDP skips the handshake and does not resend. Good for live voice and video."))
scene("os", "p,server,Process,0,1; t1,worker,Thread 1,1.5,0; t2,worker,Thread 2,1.5,2; m,cache,Memory,3,1; k,db,Disk,4.5,1",
      ("p t1 | p t2", "One process runs several threads that share the same memory."),
      ("t1 m | t2 m", "Threads read and write memory, which is very fast. Shared writes need locks."),
      ("m k", "Data in memory vanishes on a crash. A write is safe only once flushed to disk."),
      ("k m t1", "Reading from disk is far slower, so the system keeps hot data in memory."))
scene("numbers", "u,user,User,0,1; m,cache,Memory 100 ns,1.5,0; k,db,SSD about 0.1 ms,1.5,2; f,cloud,Far region 150 ms,3,1",
      ("u m u", "Reading memory takes around a hundred nanoseconds."),
      ("u k u", "A random SSD read is roughly a thousand times slower."),
      ("u f u", "A round trip across the world costs over a hundred milliseconds, and code cannot remove it."),
      ("u m u | u f u", "Averages hide slow cases. Watch the 95th and 99th percentile, where unhappy users are."))
scene("estimate", "u,user,10M daily users,0,1; r,gate,Requests per second,1.5,1; s,server,Servers,3,0; d,db,Storage,3,2",
      ("u r", "10 million users x 10 actions = 100 million requests a day."),
      ("r s", "Divide by about 100,000 seconds: roughly 1,000 per second, and plan 3 times that for peaks."),
      ("r d", "If each write stores 1 KB, 10 million writes a day is about 10 GB a day."),
      ("s d", "Multiply by years and copies to get total storage. Round numbers are enough."))
scene("req", "u,user,Customer,0,1; q,doc,Questions,1.5,1; f,box,Features,3,0; n,gate,Limits and targets,3,2; d,screen,Design,4.5,1",
      ("u q", "Ask before drawing: who uses it, how many, and what matters most?"),
      ("q f", "Functional needs: what the system must do."),
      ("q n", "Non-functional needs: speed, availability, consistency and cost."),
      ("f d | n d", "The design is the trade-off between them. Say what you are giving up."))
# ---------------- core
scene("lb", "u,user,Users,0,1; l,lb,Load balancer,1.5,1; a,server,Server A,3,0; b,server,Server B,3,1; c,server,Server C,3,2",
      ("u l a | u l b | u l c", "Requests arrive at one address and are shared among identical servers."),
      ("u l a | u l c", "Server B fails its health check, so traffic skips it.", "b"),
      ("u l a | u l c", "The two left carry more each. Plan spare capacity so they do not overload.", "b"),
      ("u l b | u l a", "B recovers and rejoins. For deploys, drain one server at a time."))
scene("cache", "u,user,User,0,1; a,server,App,1.5,1; c,cache,Cache,3,0; d,db,Database,3,2",
      ("u a c", "The app asks the cache first."),
      ("c a u", "Hit: the answer comes from fast memory."),
      ("a d a c", "Miss: read the database, then store the answer in the cache."),
      ("a d | a c", "On a write, update the database and delete the cached copy so it is not stale."),
      ("u a d", "If the cache dies, everything hits the database. Plan for it.", "c"))
scene("cdn", "u,user,User in India,0,0; v,user,User in Europe,0,2; e,cdn,Edge India,1.5,0; f,cdn,Edge Europe,1.5,2; o,store,Origin storage,4,1",
      ("u e", "A user asks the nearest edge for a file."),
      ("e o e u", "First time: the edge fetches it from the origin and keeps a copy."),
      ("u e u | v f v", "Later users are served from nearby edges. The origin stays quiet."),
      ("o e | o f", "After a change, purge the edges or use a new file name."))
scene("queue", "u,user,User,0,1; a,server,App,1.2,1; q,queue,Queue,2.6,1; w,worker,Worker 1,4,0; x,worker,Worker 2,4,2",
      ("u a q", "The app drops a job in the queue and answers the user at once."),
      ("q w | q x", "Workers take jobs when they are free."),
      ("q x", "Worker 1 crashes. Its unacknowledged job returns and Worker 2 does it.", "w"),
      ("u a q w", "A spike makes the line longer instead of breaking the app. Add workers to drain it."))
scene("db", "a,server,App,0,1; s,db,SQL database,2,0; k,cache,Key-value store,2,1; o,doc,Document store,2,2; q,gate,Access pattern,3.5,1",
      ("a s", "SQL fits related data, transactions and flexible queries."),
      ("a k", "A key-value store fits simple lookups at huge scale."),
      ("a o", "A document store fits data read together as one object."),
      ("q s | q k | q o", "Choose from how you read and write, not from fashion."))
# ---------------- data
scene("shard", "a,server,App,0,1; r,gate,Shard router,1.5,1; s,db,Shard 1,3,0; t,db,Shard 2,3,1; v,db,Shard 3,3,2",
      ("a r", "An index makes one machine fast. When it is no longer enough, split the data."),
      ("r s | r t | r v", "A shard key decides which machine holds each row."),
      ("r t", "A bad key sends most traffic to one hot shard."),
      ("r s r v", "A query without the key must ask every shard, which is slow."))
scene("search", "u,user,User,0,1; s,server,Search API,1.5,1; i,doc,Inverted index,3,0; p,cache,Prefix suggestions,3,2; d,db,Documents,4.5,0",
      ("u s p s u", "While typing, suggestions come from a prefix structure held in memory."),
      ("u s i", "The query words are looked up in an inverted index: word to list of documents."),
      ("i s", "Matches are scored and ranked, best first."),
      ("s d s u", "The top documents are fetched and returned."))
scene("repl", "a,server,App,0,1; p,db,Primary,2,1; r,db,Replica 1,4,0; s,db,Replica 2,4,2",
      ("a p", "All writes go to the primary."),
      ("p r | p s", "Changes are copied to the replicas, usually a moment later."),
      ("a r a", "Reads from a replica may be slightly old. This is replication lag."),
      ("a r", "The primary fails and a replica is promoted. Unsent writes can be lost.", "p"))
scene("engines", "w,server,Writes,0,1; m,cache,Memtable,1.5,0; l,doc,Sorted files,3,0; b,db,B-tree pages,2,2; r,user,Reads,4.5,1",
      ("w b", "A B-tree updates pages in place. Reads are quick and predictable."),
      ("w m", "An LSM tree first collects writes in memory, with a log for safety."),
      ("m l", "Full memory is written out as sorted files, which is very fast for writing."),
      ("r l r | r b r", "LSM reads may check several files; compaction merges them in the background."))
scene("tx", "a,user,Transaction A,0,0; b,user,Transaction B,0,2; l,lock,Lock or snapshot,2,1; d,db,Accounts,4,1",
      ("a l d", "A transaction is all or nothing: debit and credit happen together or not at all."),
      ("a d | b d", "Two transactions read the same balance at the same moment."),
      ("b l", "With locks, B waits. With snapshots, each reads a consistent version."),
      ("a d", "Weak isolation allows lost updates or write skew. Pick the level the data needs."))
scene("model", "a,server,App,0,1; u,db,Users table,2,0; o,db,Orders table,2,2; v,doc,Combined view,4,1",
      ("a u a o", "Normalised: each fact is stored once, and reads join tables."),
      ("u v | o v", "Denormalised: copy data into the shape the screen needs."),
      ("a v a", "Reading becomes one fast lookup."),
      ("a u v", "The price: every copy must be updated when the fact changes."))
scene("serial", "a,server,New service,0,1; e,box,Encoder,1.5,1; n,cloud,Network,3,1; b,server,Old service,4.5,1",
      ("a e", "Objects are turned into bytes: readable JSON, or compact Protobuf and Avro."),
      ("e n b", "Smaller messages cost less bandwidth and parse faster."),
      ("a e n b", "The new service adds a field. The old one ignores it, so both keep working."),
      ("b n a", "Never reuse or change the meaning of an old field number."))
scene("datatypes", "a,server,App,0,2; t,db,Time-series,2,0; w,db,Wide-column,2,1; s,doc,Search index,2,2; g,cloud,Graph,2,3; v,box,Vector store,2,4",
      ("a t", "Metrics over time go to a time-series store."),
      ("a w", "Huge write volumes by key suit a wide-column store."),
      ("a s | a g", "Text search and relationship questions have their own stores."),
      ("a v", "Similarity search over embeddings uses a vector index."),
      ("w s", "Keep copies in sync from one source of truth, usually by a change stream."))
scene("cap", "u,user,Client A,0,0; v,user,Client B,0,2; a,db,Node 1,2,0; b,db,Node 2,2,2",
      ("u a b", "Normally a write on one node is copied to the other."),
      ("u a | v b", "The network splits. The two nodes cannot talk."),
      ("u a", "Consistency first: refuse requests that cannot be kept correct.", "b"),
      ("u a | v b", "Availability first: both answer, and the copies differ until repaired."))
scene("consensus", "c,user,Client,0,1; l,server,Leader,1.8,1; a,server,Follower 1,3.6,0; b,server,Follower 2,3.6,2",
      ("c l", "The client sends a command to the leader."),
      ("l a l | l b l", "The leader copies it to followers and waits for a majority."),
      ("l a l", "One follower is down. Two of three is still a majority, so it commits.", "b"),
      ("a b a", "The leader dies. The others elect a new one with a higher term.", "l"))
scene("clocks", "a,server,Machine A,0,0; b,server,Machine B,3,1; c,server,Machine C,0,2",
      ("a b", "Each machine's clock drifts, so timestamps can disagree about order."),
      ("c b", "A later event may carry an earlier time."),
      ("a b c", "A logical clock adds a counter to messages, so cause always comes before effect."),
      ("a b | c b", "Vector clocks can also tell when two events happened independently."))
# ---------------- architecture
scene("api", "c,phone,Client,0,1; g,gate,Rate limit,1.5,1; a,server,API,3,1; k,cache,Idempotency keys,4.5,0; d,db,Database,4.5,2",
      ("c g a", "Requests pass a limit before reaching the API."),
      ("a d", "The API validates input and does the work."),
      ("c g a k", "A retry carries the same idempotency key, so the payment is not made twice."),
      ("a d a g c", "Large lists are returned in pages with a cursor."))
scene("apistyles", "c,phone,Client,0,1; r,server,REST,2,0; g,server,GraphQL,2,1; p,server,gRPC,2,2; d,db,Data,4,1",
      ("c r d", "REST: resources and standard verbs. Simple and cacheable."),
      ("c g d g c", "GraphQL: the client asks for exactly the fields it needs."),
      ("c p d", "gRPC: compact binary calls, ideal between services."),
      ("r d | g d | p d", "Pick by who calls you and what they need."))
scene("gateway", "c,phone,Client,0,1; g,gate,API gateway,1.5,1; r,doc,Service registry,2.5,3; a,server,New service,3.5,0; m,server,Old monolith,3.5,2",
      ("c g", "One front door handles login checks, limits and routing."),
      ("a r | g r", "Services register themselves, so the gateway can find them."),
      ("c g m", "At first most routes still go to the monolith."),
      ("c g a", "Move one route at a time to new services until the monolith can be retired."))
scene("micro", "u,user,User,0,1; m,box,Monolith,1.5,3; g,gate,Gateway,1.5,1; o,server,Orders,3,0; p,server,Payments,3,1; s,server,Stock,3,2",
      ("u m", "A monolith is one program: simple to build, test and deploy."),
      ("u g o | u g s", "Microservices split it so teams can release and scale separately."),
      ("g o p", "Calls now cross the network and can fail or be slow."),
      ("g o", "Payments is down. Timeouts and fallbacks stop the failure from spreading.", "p"))
scene("eventdriven", "o,server,Order service,0,1; b,queue,Event bus,1.8,1; e,worker,Email,3.8,0; s,worker,Stock,3.8,1; a,db,Read model,3.8,2",
      ("o b", "The order service publishes 'order placed' and moves on."),
      ("b e | b s", "Each interested service reacts on its own."),
      ("b a", "A read model is built from events for fast queries (CQRS)."),
      ("b a", "With event sourcing, replaying the events rebuilds the state."))
scene("resil", "u,user,User,0,1; a,server,App,1.5,1; b,gate,Circuit breaker,3,1; d,server,Dependency,4.5,1; f,cache,Fallback,3,3",
      ("u a b d", "Every call has a timeout, and retries wait longer each time."),
      ("a b d", "The dependency fails again and again.", "d"),
      ("a b f a u", "The breaker opens: calls stop at once and a fallback answers.", "d"),
      ("a b d b a", "Later a test call succeeds and the breaker closes."))
scene("ratelimiter", "c,user,Client,0,1; l,gate,Limiter,2,1; t,queue,Token bucket,2,3; a,server,API,4,1",
      ("t l", "Tokens drip into the bucket at a steady rate, up to a maximum."),
      ("c l a", "Each request takes one token and passes."),
      ("c l a | c l a", "A short burst is allowed while saved tokens remain."),
      ("c l c", "Bucket empty: reject with 429 and say when to retry.", "a"))
# ---------------- reliability
scene("observe", "u,user,User,0,1; s,server,Service,1.5,1; m,screen,Metrics,3.5,0; l,doc,Logs,3.5,1; t,box,Traces,3.5,2",
      ("u s", "Requests hit the service."),
      ("s m", "Metrics show that something is wrong: errors, latency, traffic."),
      ("s t", "A trace shows where the time went across services."),
      ("s l", "Logs explain why. Alert on what users feel."))
scene("slo", "u,user,Users,0,1; s,server,Service,1.5,1; i,screen,SLI measured,3,0; b,queue,Error budget,3,2; t,worker,Team,4.5,1",
      ("u s i", "An SLI measures what users experience, such as the share of good requests."),
      ("i b", "A 99.9% target leaves a 0.1% budget: about 43 minutes a month."),
      ("b t", "Budget left: ship features."),
      ("b t", "Budget spent: slow down and fix reliability."))
scene("chaos", "e,worker,Experiment,0,1; a,server,Server A,2,0; b,server,Server B,2,2; m,screen,Monitoring,4,1; o,user,On call,5.5,1",
      ("e a", "State what you expect, then break one small thing on purpose."),
      ("e a", "Server A is stopped. Does traffic move to B?", "a"),
      ("b m o", "Watch the dashboards. Stop the test if users are hurt.", "a"),
      ("o a", "In a real incident: assign a leader, restore service first, learn afterwards."))
scene("dr", "u,user,Users,0,1; g,cdn,Global routing,1.5,1; a,db,Region 1,3.5,0; b,db,Region 2,3.5,2",
      ("u g a", "Users are served by the main region."),
      ("a b", "Data is copied to a second region."),
      ("u g b", "The main region is lost and traffic fails over.", "a"),
      ("g b", "RPO is how much data you lost. RTO is how long recovery took. Test both.", "a"))
scene("auth", "u,user,User,0,1; a,server,Auth service,1.8,0; k,lock,Password hashes,3.5,0; s,server,API,1.8,2; d,db,Data,3.5,2",
      ("u a k", "Passwords are stored only as slow, salted hashes."),
      ("a u", "After login the user receives a short-lived token or session."),
      ("u s", "Each request carries it. Authentication: who are you?"),
      ("s d", "Authorisation: are you allowed to touch this record? Check every time."))
scene("netsec", "u,user,Internet,0,1; f,gate,Firewall and TLS,1.5,1; w,server,Public subnet,3,1; a,server,Private app,4.5,1; d,lock,Private database,6,1",
      ("u f w", "Traffic is encrypted and filtered at the edge."),
      ("w a", "Application servers have no public address."),
      ("a d", "The database accepts connections only from the application."),
      ("w a d", "Zero trust: every service proves who it is, even inside the network."))
# ---------------- cloud
scene("containers", "i,doc,Image,0,1; o,gate,Kubernetes,1.5,1; a,box,Pod A,3,0; b,box,Pod B,3,1; c,box,Pod C,3,2",
      ("i o", "Code and its dependencies are packaged into one image."),
      ("o a | o b | o c", "You ask for three copies and Kubernetes places them."),
      ("o a | o c", "A pod dies.", "b"),
      ("o b", "Kubernetes notices the count is wrong and starts a replacement."))
scene("iac", "d,user,Developer,0,1; g,doc,Code in git,1.5,1; p,screen,Plan,3,1; c,cloud,Cloud resources,4.5,1; s,db,State file,3,3",
      ("d g", "Infrastructure is described in files and reviewed like code."),
      ("g p", "A plan shows exactly what will change before anything happens."),
      ("p c", "Apply makes the cloud match the files."),
      ("c s p", "State remembers what exists, so manual changes show up as drift."))
scene("serverless", "e,user,Events,0,1; p,gate,Platform,1.5,1; a,worker,Function 1,3,0; b,worker,Function 2,3,1; c,worker,Function 3,3,2; d,db,Database,4.5,1",
      ("e p", "Nothing runs until an event arrives."),
      ("p a", "The first call waits for a cold start."),
      ("p a | p b | p c", "More events create more copies automatically."),
      ("a d | b d | c d", "Many copies can exhaust database connections. Use a pooler or a limit."))
scene("deploy", "p,doc,CI pipeline,0,1; l,lb,Router,1.5,1; a,server,Version 1,3,0; b,server,Version 2,3,2; m,screen,Health checks,4.5,1",
      ("p b", "Tests pass and the new version is started beside the old one."),
      ("l a | l b", "Canary: send a small share of traffic to version 2."),
      ("b m", "Watch errors and latency."),
      ("l a", "Version 2 misbehaves, so send everyone back to version 1.", "b"))
scene("scale", "u,user,Users,0,1; l,lb,Load balancer,1.5,1; a,server,App servers,3,1; c,cache,Cache,4.5,0; d,db,Database,4.5,2; r,db,Read replica,6,2",
      ("u a d", "Start simple: one app server and one database."),
      ("u l a", "Add servers behind a load balancer."),
      ("a c", "Cache the busy reads."),
      ("d r", "Add replicas, then shard only when you must. Fix the real bottleneck first."))
# ---------------- data intensive
scene("streaming", "p,server,Producer,0,1; a,queue,Partition 0,2,0; b,queue,Partition 1,2,2; c,worker,Consumer 1,4,0; d,worker,Consumer 2,4,2",
      ("p a | p b", "Events are appended to partitions chosen by key."),
      ("a c | b d", "Each partition is read by one consumer in a group, in order."),
      ("a d | b d", "A consumer fails and its partition moves to another.", "c"),
      ("a d", "The log keeps events, so a consumer can rewind and replay."))
scene("batch", "s,store,Raw data,0,1; m,worker,Map,1.5,0; n,worker,Map,1.5,2; h,gate,Shuffle,3,1; r,worker,Reduce,4.5,1; w,db,Warehouse,6,1",
      ("s m | s n", "The data is split and many machines process pieces at once."),
      ("m h | n h", "Results are grouped by key and moved across the network."),
      ("h r", "Each group is combined into a result."),
      ("r w", "The warehouse stores it in columns for fast analysis."))
# ---------------- low-level design
scene("solid", "o,box,Order,0,1; i,gate,Interface,2,1; a,box,Card payment,4,0; b,box,UPI payment,4,2",
      ("o i", "Code depends on an interface, not on one concrete class."),
      ("i a", "Each class has one reason to change."),
      ("i b", "Add a new payment type without editing Order."),
      ("i a | i b", "Any implementation can replace another without surprises."))
scene("oop", "r,doc,Requirements,0,1; n,box,Nouns become classes,1.8,1; a,box,Verbs become methods,3.6,1; t,screen,Check scenarios,5.4,1",
      ("r n", "Find the things in the problem."),
      ("n a", "Give each class the actions that use its own data."),
      ("a t", "Walk through real scenarios and edge cases."),
      ("t n", "Adjust the model where a scenario feels awkward."))
scene("patterns", "c,user,Caller,0,1; f,gate,Factory,1.8,0; s,box,Strategy,1.8,2; o,box,Observer subject,3.6,1; a,screen,Listener,5.4,0; b,screen,Listener,5.4,2",
      ("c f", "Factory: one place decides which object to create."),
      ("c s", "Strategy: swap an algorithm without changing the caller."),
      ("o a | o b", "Observer: listeners are told when something changes."),
      ("c o", "Use a pattern only when it removes a real problem."))
scene("conc", "a,worker,Thread A,0,0; b,worker,Thread B,0,2; l,lock,Lock,2,1; v,db,Shared counter,4,1",
      ("a v | b v", "Both read 5, both write 6. One update is lost."),
      ("a l v", "With a lock, A goes first."),
      ("b l", "B waits for the lock to be free."),
      ("b l v", "The result is 7. Take locks in one order to avoid deadlock."))
scene("parking", "c,phone,Car,0,1; g,gate,Entry gate,1.5,1; m,server,Spot manager,3,1; s,box,Spots,4.5,0; t,doc,Ticket,4.5,2",
      ("c g m", "A car arrives and asks for a spot."),
      ("m s", "A free spot of the right size is chosen and locked, so two cars cannot get it."),
      ("m t g c", "A ticket records the time and spot."),
      ("c g m t", "On exit, compute the fee, free the spot and handle a lost ticket."))
scene("lru", "c,user,Caller,0,1; h,doc,Hash map,2,0; n,box,Newest,2,2; m,box,Middle,3.5,2; o,box,Oldest,5,2",
      ("c h", "The map finds an item in constant time."),
      ("h n", "A used item moves to the front of the linked list."),
      ("n m o", "The order from newest to oldest is kept by the list."),
      ("c h", "When full, drop the oldest from both structures.", "o"))
# ---------------- case studies
scene("urlshort", "u,user,User,0,1; a,server,API,1.5,1; k,gate,Key generator,2.5,3; c,cache,Cache,3.5,0; d,db,Database,3.5,2",
      ("u a k", "Create: a unique short code is generated."),
      ("a d", "Store code and long address."),
      ("u a c a u", "Visit: popular codes are answered from the cache and redirected."),
      ("a d a c", "A miss reads the database and fills the cache."))
scene("chat", "a,phone,Alice,0,0; b,phone,Bob,0,2; g,server,Chat gateway,2,1; d,db,Message store,4,0; q,queue,Offline queue,4,2",
      ("a g", "Each phone keeps a live connection to a gateway."),
      ("g d g a", "The message is saved, then Alice gets 'sent'."),
      ("g b g a", "It is pushed to Bob, whose reply confirms 'delivered'."),
      ("a g q", "Bob is offline, so it waits and is sent when he returns.", "b"))
scene("geo", "d,phone,Drivers,0,0; r,user,Rider,0,2; s,server,Location service,2,1; i,cache,Grid index,4,1",
      ("d s i", "Drivers send positions every few seconds."),
      ("s i", "The map is cut into cells and each driver is filed under a cell."),
      ("r s i", "A search looks only at the rider's cell and its neighbours."),
      ("i s r", "Candidates are sorted by distance and returned."))
scene("feed", "w,user,Author,0,0; r,user,Reader,0,2; p,server,Post service,1.8,0; f,queue,Fan-out,3.6,0; t,cache,Timelines,3.6,2; d,db,Posts,5.4,0",
      ("w p d", "A post is saved."),
      ("p f t", "Fan-out on write: add it to each follower's timeline."),
      ("r t r", "Reading a ready timeline is very fast."),
      ("r t d", "For celebrities, fetch their posts at read time and merge."))
scene("ecommerce", "u,user,Shopper,0,1; c,cache,Catalogue cache,1.8,0; o,server,Order service,1.8,2; s,db,Stock,3.6,1; q,queue,Order events,3.6,2; p,server,Payment,5.4,2",
      ("u c u", "Browsing is served from caches."),
      ("u o s", "At checkout, stock is reserved so it cannot be sold twice."),
      ("o q p", "Payment is processed with an idempotency key."),
      ("o s", "Payment fails, so a compensating step releases the stock.", "p"))
scene("notify", "e,server,Event source,0,1; q,queue,Queue,1.8,1; w,worker,Sender,3.6,1; p,cloud,Push provider,5.4,0; m,cloud,SMS and email,5.4,2; d,db,Preferences,3.6,3",
      ("e q w", "Events are queued so spikes are absorbed."),
      ("w d w", "Check preferences, quiet hours and whether it was already sent."),
      ("w p | w m", "Deliver through each channel."),
      ("w q w m", "A provider fails: retry with backoff or use another channel.", "p"))
scene("netflix", "c,user,Creator,0,0; s,store,Raw video,1.5,0; t,worker,Transcoder,3,0; o,store,Encoded chunks,4.5,0; e,cdn,Edge,4.5,2; v,phone,Viewer,2,2",
      ("c s", "The original video is uploaded."),
      ("s t o", "Workers encode it into several qualities, in short chunks."),
      ("o e", "Chunks are copied close to viewers."),
      ("v e v", "The player picks the quality that fits its connection, chunk by chunk."))
scene("kvstore", "c,user,Client,0,1; r,gate,Coordinator,1.8,1; a,db,Replica A,3.8,0; b,db,Replica B,3.8,1; d,db,Replica C,3.8,2",
      ("c r", "The key is hashed to find which replicas own it."),
      ("r a r | r b r", "A write succeeds once W replicas confirm."),
      ("r a r | r b r", "C is down. With 2 of 3, reads and writes continue.", "d"),
      ("b d", "C returns and is repaired. If R + W > N, reads meet the latest write."))
scene("clickstream", "u,phone,Browsers,0,1; c,server,Collector,1.5,1; l,queue,Event log,3,1; s,worker,Stream job,4.5,0; r,store,Raw archive,4.5,2; d,screen,Dashboard,6,0",
      ("u c l", "Clicks are collected and appended to a log."),
      ("l s", "A stream job counts them in time windows."),
      ("s d", "Dashboards update within seconds."),
      ("l r", "Raw events are archived so results can be recomputed."))
scene("interview", "a,doc,Requirements,0,1; b,gate,Estimates,1.5,1; c,box,API and data,3,1; d,server,High-level design,4.5,1; e,screen,Deep dive,6,1",
      ("a b", "Spend a few minutes agreeing what to build, then size it."),
      ("b c", "Define the API and the data model."),
      ("c d", "Draw the main components and follow one request."),
      ("d e", "Go deep on the hardest part, and talk about failures and trade-offs."))
# ---------------- building
scene("mvp", "i,cloud,Idea,0,1; u,user,Target users,1.5,1; c,box,Core feature,3,1; r,server,Release,4.5,1; f,screen,Feedback,6,1",
      ("i u", "Name who has the problem."),
      ("u c", "Build only the one thing that solves it."),
      ("c r", "Release early to a few people."),
      ("r f c", "Use what you learn to decide the next step. Leave the rest out."))
scene("backend", "c,phone,Client,0,1; v,gate,Validation,1.5,1; s,server,Service logic,3,1; r,box,Data layer,4.5,1; d,db,Database,6,1",
      ("c v", "Input is checked at the door."),
      ("v s", "Business rules live in one layer."),
      ("s r d", "Only the data layer talks to the database, and migrations version its shape."),
      ("d r s v c", "Errors return clear messages without leaking internals."))
scene("projects", "p,doc,Pick a project,0,1; b,worker,Build,2,1; t,screen,Test it,4,1; s,user,Show it,6,1",
      ("p b", "Choose any project that interests you."),
      ("b t", "Build the smallest working version first."),
      ("t b", "Break it, find the weak point and improve it."),
      ("t s", "Tick it off when you can demonstrate the result."))


# ---------------- detailed stories: messages in order, what each part says, and what each part is
R = True  # marks a reply

SERVER = ("A computer running a copy of the app. Any of the copies can answer any request.", "One of several identical bank counters.")
story("lb", {
    "u": ("People using the app. Each tap or page load sends a request.", "Customers walking into a bank."),
    "l": ("Receives every request and passes it to a server that is healthy.", "The person at the door who sends you to a free counter."),
    "a": SERVER, "b": SERVER, "c": SERVER},
    [("u", "l", "Show me my page", "I want to open the app"),
     ("l", "a", "Request 1", "A takes the first one"),
     ("a", "l", "Page ready", "", R),
     ("l", "u", "Here is your page", "", R),
     ("l", "b", "Request 2", "The next one goes to B"),
     ("l", "c", "Request 3", "Then C, and round again")],
    [("l", "b", "Are you healthy?", "Time for a health check"),
     ("u", "l", "Next request", "I want another page"),
     ("l", "a", "You take this", "B is silent, so I skip it"),
     ("l", "c", "And you take this", "")],
    [("u", "l", "Many requests", "Lots of us are online"),
     ("l", "a", "Extra work", "Only A and C are left"),
     ("l", "c", "Extra work", ""),
     ("a", "l", "Busy but coping", "Good that I had room to spare", R)],
    [("b", "l", "I am healthy", "I am back", R),
     ("u", "l", "New request", ""),
     ("l", "b", "Welcome back, B", "B can take work again"),
     ("l", "a", "Finish, no new work", "To update A, I drain it first")])

story("cache", {
    "u": ("Someone asking the app for a page.", "A customer ordering food."),
    "a": ("The program that handles the request and decides where to get the data.", "The cook."),
    "c": ("A small, very fast memory for things that are asked for often.", "Spices kept right next to the stove."),
    "d": ("The permanent, complete copy of the data. Safe, but slower to ask.", "The big storeroom at the back.")},
    [("u", "a", "Show product 42", "I open a product page"),
     ("a", "c", "Got product 42?", "I check the cache first")],
    [("c", "a", "Yes, here it is", "Hit! I have it", R),
     ("a", "u", "Product 42", "", R)],
    [("a", "c", "Got product 7?", "A different product now"),
     ("c", "a", "No", "Miss: I do not have it", R),
     ("a", "d", "Send product 7", "So I ask the database"),
     ("d", "a", "Product 7", "", R),
     ("a", "c", "Keep a copy", "Next time will be fast")],
    [("a", "d", "New price for 42", "The price has changed"),
     ("d", "a", "Saved", "", R),
     ("a", "c", "Delete product 42", "The old copy is wrong now")],
    [("u", "a", "Show product 42", ""),
     ("a", "d", "Send product 42", "Cache is down, I use the database"),
     ("d", "a", "Here, but slower", "Everyone is asking me now", R),
     ("a", "u", "Product 42", "", R)])

WORKER = ("A program that takes jobs from the queue and does them in the background.", "A cook picking up the next order slip.")
story("queue", {
    "u": ("Someone placing an order.", "A customer at a food counter."),
    "a": ("Takes the order, saves a job to do later, and answers straight away.", "The cashier."),
    "q": ("A waiting line of jobs. A job stays until a worker confirms it is done.", "The row of order slips in a kitchen."),
    "w": WORKER, "x": WORKER},
    [("u", "a", "Place my order", "I just bought something"),
     ("a", "q", "Job: send receipt", "I will note the email as a job"),
     ("q", "a", "Job saved", "", R),
     ("a", "u", "Order received", "No need to wait for the email", R)],
    [("w", "q", "Any work?", "I am free"),
     ("q", "w", "Job 1", "", R),
     ("x", "q", "Any work?", "I am free too"),
     ("q", "x", "Job 2", "", R)],
    [("q", "x", "Job 1 again", "Worker 1 never confirmed it", R),
     ("x", "q", "Job 1 done", "I finished it")],
    [("u", "a", "100 orders at once", "The sale has started!"),
     ("a", "q", "100 jobs", "I just add them to the line"),
     ("q", "w", "One job", "The line grows, nothing breaks", R),
     ("w", "q", "Done. Next?", "More workers would clear it faster")])


def main() -> None:
    root = Path(__file__).resolve().parents[1] / "app" / "content"
    lessons = [l["id"] for l in json.loads((root / "lessons.json").read_text())["lessons"]]
    assert set(lessons) == set(SCENES), set(lessons) ^ set(SCENES)
    (root / "scenes.json").write_text(json.dumps(SCENES, indent=1, ensure_ascii=False))
    print("wrote", len(SCENES))


if __name__ == "__main__":
    main()
