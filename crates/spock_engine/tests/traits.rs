//! End-to-end model-checking tests for traits, opaque `any Trait` fields, multi-impl model
//! expansion, and linearity (`&self` vs `self`) across both CPU and VM backends.

mod common;

use spock_engine::Outcome;

use common::{check_both, load};

const TOKEN_RING: &str = "
const N: Int;
type Node = 0..N;
type Sent = | Delivered | Lost;

trait Net {
    action init() -> Self;
    fn pending(&self) -> Int;
    spec fn in_flight(&self) -> Set<Node>;
    action send(self, to: Node) -> (Self, Sent);
    action recv(self) -> (Self, Node);
}

struct GoodNet {
    buf: Set<Node>,
}

impl Net for GoodNet {
    action init() -> Self { GoodNet { buf: {} } }
    fn pending(&self) -> Int { self.buf.len() }
    spec fn in_flight(&self) -> Set<Node> { self.buf }
    action send(self, to: Node) -> (Self, Sent) {
        (Self { buf: self.buf | {to} }, Sent::Delivered)
    }
    action recv(self) -> (Self, Node) {
        let to = one_of(self.buf);
        (Self { buf: self.buf - {to} }, to)
    }
}

struct ShittyNet {
    buf: Set<Node>,
    dropped: 0..=1,
}

impl Net for ShittyNet {
    action init() -> Self { ShittyNet { buf: {}, dropped: 0 } }
    fn pending(&self) -> Int { self.buf.len() }
    spec fn in_flight(&self) -> Set<Node> { self.buf }
    action send(self, to: Node) -> (Self, Sent) {
        any {
            (Self { ..self, buf: self.buf | {to} }, Sent::Delivered),
            (Self { ..self, dropped: 1 }, Sent::Lost),
        }
    }
    action recv(self) -> (Self, Node) {
        let to = one_of(self.buf);
        (Self { ..self, buf: self.buf - {to} }, to)
    }
}

struct State {
    has: Map<Node, Bool>,
    net: any Net,
    retries: 0..=2,
}

impl State {
    action init() -> State {
        let net = Net::init();
        State {
            has: { n -> n == 0 for n: Node },
            net,
            retries: 0,
        }
    }

    action pass(self, n: Node) -> State {
        require self.has[n];
        require self.net.pending() == 0;
        let (net2, res) = self.net.send((n + 1) % N);
        match res {
            Delivered => Self { ..self, has: self.has.update(n, false), net: net2 },
            Lost => Self {
                ..self,
                net: net2,
                retries: if self.retries < 2 { self.retries + 1 } else { 2 },
            },
        }
    }

    action deliver(self) -> State {
        let (net2, to) = self.net.recv();
        Self { ..self, has: self.has.update(to, true), net: net2 }
    }

    action next(self) -> State {
        any {
            any n: Node { self.pass(n) },
            self.deliver(),
        }
    }

    fn one_token(self) -> Bool {
        let held = { n for n: Node if self.has[n] }.len();
        held + self.net.in_flight().len() == 1
    }

    fn no_retries(self) -> Bool {
        self.retries == 0
    }
}

model ring {
    const N = 3;
    init = State::init;
    next = State::next;
    invariants = [State::one_token];
}

model strict {
    ..ring;
    invariants = [State::one_token, State::no_retries];
}
";

#[test]
fn trait_implementations_check_independently_on_both_backends() {
    // Safety (`one_token`) holds for BOTH GoodNet and ShittyNet.
    let good = check_both(&load(TOKEN_RING, "ring[Net=GoodNet]"));
    assert_eq!(good.outcome, Outcome::Ok);
    assert_eq!(good.distinct, 6);

    let shitty = check_both(&load(TOKEN_RING, "ring[Net=ShittyNet]"));
    assert_eq!(shitty.outcome, Outcome::Ok);
    // ShittyNet explores retries 0, 1, 2 + dropped flag => strictly more distinct states.
    assert!(shitty.distinct > good.distinct, "shitty={} good={}", shitty.distinct, good.distinct);

    // `no_retries` passes on GoodNet, and FAILS on ShittyNet!
    let strict_good = check_both(&load(TOKEN_RING, "strict[Net=GoodNet]"));
    assert_eq!(strict_good.outcome, Outcome::Ok);

    let strict_shitty = check_both(&load(TOKEN_RING, "strict[Net=ShittyNet]"));
    assert!(
        matches!(strict_shitty.outcome, Outcome::InvariantViolated { ref name, .. } if name == "State::no_retries"),
        "expected no_retries violation on ShittyNet, got {:?}",
        strict_shitty.outcome
    );
}

#[test]
fn wrapper_impl_composes_over_inner_concrete_impl() {
    let src = "
        type Task = 0..2;
        type Status = | Missing | Open | Done;
        type Ack = | Ok | Failed;

        trait Db {
            action init() -> Self;
            action put(self, t: Task, s: Status) -> (Self, Ack);
            action get(&self, t: Task) -> Status;
        }

        struct Mem { rows: Map<Task, Status> }

        impl Db for Mem {
            action init() -> Self { Mem { rows: { t -> Status::Missing for t: Task } } }
            action put(self, t: Task, s: Status) -> (Self, Ack) {
                (Self { rows: self.rows.update(t, s) }, Ack::Ok)
            }
            action get(&self, t: Task) -> Status { self.rows[t] }
        }

        // Composition over inheritance: Flaky wraps Mem and fails every 2nd write.
        struct Flaky { inner: Mem, calls: 0..2 }

        impl Db for Flaky {
            action init() -> Self {
                let inner = Mem::init();
                Flaky { inner, calls: 0 }
            }
            action get(&self, t: Task) -> Status { self.inner.get(t) }
            action put(self, t: Task, s: Status) -> (Self, Ack) {
                if self.calls == 1 {
                    (Self { ..self, calls: 0 }, Ack::Failed)
                } else {
                    let (inner, ack) = self.inner.put(t, s);
                    (Self { inner, calls: self.calls + 1 }, ack)
                }
            }
        }

        struct App { shown: Map<Task, Status>, finished: Set<Task>, db: any Db }

        impl App {
            action init() -> App {
                let db = Db::init();
                App { shown: { t -> Status::Missing for t: Task }, finished: {}, db }
            }
            action add(self, t: Task) -> App {
                require self.shown[t] == Status::Missing;
                let (db, ack) = self.db.put(t, Status::Open);
                match ack {
                    Ack::Ok => App { ..self, shown: self.shown.update(t, Status::Open), db },
                    Ack::Failed => App { ..self, db },
                }
            }
            action complete(self, t: Task) -> App {
                require self.shown[t] == Status::Open;
                let (db, _) = self.db.put(t, Status::Done); // bug: ack ignored
                App {
                    ..self,
                    shown: self.shown.update(t, Status::Done),
                    finished: self.finished | {t},
                    db,
                }
            }
            action refresh(self, t: Task) -> App {
                let s = self.db.get(t);
                App { ..self, shown: self.shown.update(t, s) }
            }
            action next(self) -> App {
                any t: Task { self.add(t), self.complete(t), self.refresh(t) }
            }
            fn no_zombies(self) -> Bool {
                all t in self.finished { self.shown[t] != Status::Open }
            }
        }

        model app {
            init = App::init;
            next = App::next;
            invariants = [App::no_zombies];
        }
    ";

    let mem = check_both(&load(src, "app[Db=Mem]"));
    assert_eq!(mem.outcome, Outcome::Ok);

    let flaky = check_both(&load(src, "app[Db=Flaky]"));
    match &flaky.outcome {
        Outcome::InvariantViolated { name, trace } => {
            assert_eq!(name, "App::no_zombies");
            assert!(!trace.is_empty());
            // Verify SROA unflattening restored the nested `Flaky { inner: Mem { rows }, calls }` struct!
            for st in trace {
                assert_eq!(st.fields.len(), 3, "App has 3 top-level fields");
                assert!(
                    matches!(st.fields[2], spock_ir::Value::Struct(_, ref inner) if inner.len() == 2),
                    "db field must decode as nested Flaky struct, got {:?}",
                    st.fields[2]
                );
            }
        }
        other => panic!("expected App::no_zombies violation on Flaky wrapper, got {other:?}"),
    }
}

#[test]
fn sroa_flattens_opaque_traits_and_preserves_exact_counts_and_traces() {
    let prog = load(TOKEN_RING, "strict[Net=ShittyNet]");
    let flat = spock_ir::sroa::flatten_opaque_fields(&prog).expect("ShittyNet flattens");
    assert_eq!(flat.program.state_fields().len(), 4, "has, net$buf, net$dropped, retries");
    assert_eq!(flat.program.opaque_fields, vec![(1, 0), (2, 0)]);

    // Unflattened report on violation preserves exact 3-field State with nested ShittyNet struct.
    let rep = check_both(&prog);
    match &rep.outcome {
        Outcome::InvariantViolated { name, trace } => {
            assert_eq!(name, "State::no_retries");
            for st in trace {
                assert_eq!(st.fields.len(), 3);
                assert!(matches!(st.fields[1], spock_ir::Value::Struct(_, ref fs) if fs.len() == 2));
            }
        }
        other => panic!("expected no_retries violation, got {other:?}"),
    }
}
