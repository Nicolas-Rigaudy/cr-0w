package push

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// device is a fake browser: its key pair and auth secret, to decrypt what core sends.
type device struct {
	priv *ecdh.PrivateKey
	auth []byte
}

func newDevice(t *testing.T, endpoint string) (device, Subscription) {
	t.Helper()
	priv, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	d := device{priv: priv, auth: make([]byte, 16)}
	rand.Read(d.auth)
	var s Subscription
	s.Endpoint = endpoint
	s.Keys.P256dh = b64.EncodeToString(priv.PublicKey().Bytes())
	s.Keys.Auth = b64.EncodeToString(d.auth)
	s.Device = "phone"
	return d, s
}

// open is the browser side of RFC 8291.
func (d device) open(t *testing.T, body []byte) []byte {
	t.Helper()
	salt, rs, idlen := body[:16], binary.BigEndian.Uint32(body[16:20]), int(body[20])
	if rs != recordSize || idlen != 65 {
		t.Fatalf("header rs=%d idlen=%d", rs, idlen)
	}
	asRaw := body[21 : 21+idlen]
	as, err := ecdh.P256().NewPublicKey(asRaw)
	if err != nil {
		t.Fatal(err)
	}
	secret, err := d.priv.ECDH(as)
	if err != nil {
		t.Fatal(err)
	}
	cek, nonce, err := deriveKeys(secret, d.auth, salt, d.priv.PublicKey().Bytes(), asRaw)
	if err != nil {
		t.Fatal(err)
	}
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	plain, err := gcm.Open(nil, nonce, body[21+idlen:], nil)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	if plain[len(plain)-1] != 2 {
		t.Fatalf("last record delimiter %d", plain[len(plain)-1])
	}
	return plain[:len(plain)-1]
}

type hit struct {
	header http.Header
	body   []byte
}

// pushService records every request; status answers them.
func pushService(t *testing.T, status int) (*httptest.Server, *[]hit, *sync.Mutex) {
	var mu sync.Mutex
	var hits []hit
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		hits = append(hits, hit{r.Header.Clone(), b})
		mu.Unlock()
		w.WriteHeader(status)
	}))
	t.Cleanup(srv.Close)
	return srv, &hits, &mu
}

func newSender(t *testing.T, srv *httptest.Server, cfg Config) *Sender {
	t.Helper()
	s, err := Open(t.TempDir(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	s.Client = srv.Client()
	return s
}

func TestKeysPersistPrivate(t *testing.T) {
	p := filepath.Join(t.TempDir(), "push", "vapid.json")
	a, err := LoadKeys(p)
	if err != nil {
		t.Fatal(err)
	}
	fi, err := os.Stat(p)
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("mode %v err %v", fi.Mode(), err)
	}
	b, err := LoadKeys(p)
	if err != nil || a.Public() != b.Public() {
		t.Fatalf("reload changed the key: %v", err)
	}
	if raw, _ := b64.DecodeString(a.Public()); len(raw) != 65 || raw[0] != 4 {
		t.Fatalf("public key not an uncompressed point")
	}
}

func TestWebPushRoundTrip(t *testing.T) {
	srv, hits, _ := pushService(t, http.StatusCreated)
	s := newSender(t, srv, Config{Contact: "mailto:me@example.org"})
	dev, sub := newDevice(t, srv.URL+"/push/abc")
	if err := s.Subscribe(sub); err != nil {
		t.Fatal(err)
	}
	ev := Event{Kind: KindAsk, Title: "Question from cr-0w", Ref: "inbox:m1/q1", URL: "/inbox?item=m1%2Fq1", Urgent: true}
	if err := s.Notify(context.Background(), ev); err != nil {
		t.Fatal(err)
	}
	if len(*hits) != 1 {
		t.Fatalf("hits %d", len(*hits))
	}
	h := (*hits)[0]
	var n Notice
	if err := json.Unmarshal(dev.open(t, h.body), &n); err != nil {
		t.Fatal(err)
	}
	if n.Kind != KindAsk || n.URL != ev.URL || n.Tag != ev.Ref || n.Title != ev.Title {
		t.Fatalf("notice %+v", n)
	}
	if h.header.Get("Content-Encoding") != "aes128gcm" || h.header.Get("Urgency") != "high" || h.header.Get("TTL") == "" {
		t.Fatalf("headers %v", h.header)
	}
	checkVAPID(t, h.header.Get("Authorization"), s.PublicKey(), srv.URL)
}

// checkVAPID verifies the JWT signature against the public key and the audience.
func checkVAPID(t *testing.T, auth, pub, origin string) {
	t.Helper()
	tok, k, ok := strings.Cut(strings.TrimPrefix(auth, "vapid t="), ", k=")
	if !ok || k != pub {
		t.Fatalf("authorization %q", auth)
	}
	parts := strings.Split(tok, ".")
	if len(parts) != 3 {
		t.Fatalf("jwt %q", tok)
	}
	raw, _ := b64.DecodeString(pub)
	key, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), raw)
	if err != nil {
		t.Fatal(err)
	}
	sig, _ := b64.DecodeString(parts[2])
	h := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if !ecdsa.Verify(key, h[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Fatal("bad VAPID signature")
	}
	var c struct {
		Aud string `json:"aud"`
		Sub string `json:"sub"`
		Exp int64  `json:"exp"`
	}
	claims, _ := b64.DecodeString(parts[1])
	json.Unmarshal(claims, &c)
	if c.Aud != origin || c.Sub != "mailto:me@example.org" || c.Exp <= time.Now().Unix() {
		t.Fatalf("claims %+v", c)
	}
}

func TestGoneDeviceIsDropped(t *testing.T) {
	srv, _, _ := pushService(t, http.StatusGone)
	s := newSender(t, srv, Config{})
	_, sub := newDevice(t, srv.URL+"/push/old")
	s.Subscribe(sub)
	if err := s.Notify(context.Background(), Event{Kind: KindMission, Title: "Mission done: cr-0w", Ref: "m"}); err != nil {
		t.Fatal(err)
	}
	if subs, _ := s.Subscriptions(); len(subs) != 0 {
		t.Fatalf("gone device kept: %v", subs)
	}
}

func TestSubscribeRefusesBadKeys(t *testing.T) {
	s, _ := Open(t.TempDir(), Config{})
	var sub Subscription
	sub.Endpoint = "http://push.example/x"
	if s.Subscribe(sub) == nil {
		t.Fatal("http endpoint accepted")
	}
	sub.Endpoint = "https://push.example/x"
	sub.Keys.P256dh, sub.Keys.Auth = "abc", "abc"
	if s.Subscribe(sub) == nil {
		t.Fatal("bad keys accepted")
	}
}

func TestMuteDropsKind(t *testing.T) {
	srv, hits, _ := pushService(t, http.StatusCreated)
	s := newSender(t, srv, Config{})
	_, sub := newDevice(t, srv.URL+"/p")
	s.Subscribe(sub)
	if err := s.SaveSettings(Settings{Mute: []string{KindMission}}); err != nil {
		t.Fatal(err)
	}
	s.Notify(context.Background(), Event{Kind: KindMission, Title: "Mission done: x", Ref: "m1"})
	s.Notify(context.Background(), Event{Kind: KindPrompt, Title: "Permission prompt: x", Ref: "p1"})
	if len(*hits) != 1 {
		t.Fatalf("hits %d, want only the prompt", len(*hits))
	}
	if s.SaveSettings(Settings{Mute: []string{"signal"}}) == nil {
		t.Fatal("unknown kind accepted")
	}
}

// AC3: quiet hours hold non-urgent notices and send one digest after.
func TestQuietHoursHoldThenDigest(t *testing.T) {
	srv, hits, _ := pushService(t, http.StatusCreated)
	s := newSender(t, srv, Config{})
	dev, sub := newDevice(t, srv.URL+"/p")
	s.Subscribe(sub)
	s.SaveSettings(Settings{Quiet: &Quiet{Start: "22:00", End: "07:30"}})
	night := time.Date(2026, 12, 16, 23, 10, 0, 0, time.Local)
	s.Now = func() time.Time { return night }
	ctx := context.Background()
	s.Notify(ctx, Event{Kind: KindMission, Title: "Mission done: a", Ref: "m1", URL: "/desk/m/m1"})
	s.Notify(ctx, Event{Kind: KindAsk, Title: "Question from b", Ref: "q1", URL: "/inbox?item=q1"})
	s.Notify(ctx, Event{Kind: KindAsk, Title: "Question from b", Ref: "q1", URL: "/inbox?item=q1"})
	if len(*hits) != 0 {
		t.Fatalf("sent during quiet hours: %d", len(*hits))
	}
	s.Notify(ctx, Event{Kind: KindPrompt, Title: "Permission prompt: c", Ref: "p1", Urgent: true})
	if len(*hits) != 1 {
		t.Fatalf("urgent held: %d", len(*hits))
	}
	if n, _ := s.Flush(ctx); n != 0 {
		t.Fatal("flushed during quiet hours")
	}
	s.Now = func() time.Time { return night.Add(9 * time.Hour) }
	n, err := s.Flush(ctx)
	if err != nil || n != 2 {
		t.Fatalf("flush %d %v", n, err)
	}
	if len(*hits) != 2 {
		t.Fatalf("hits %d, want one digest", len(*hits))
	}
	var d Notice
	json.Unmarshal(dev.open(t, (*hits)[1].body), &d)
	if d.Kind != "digest" || d.Count != 2 || d.URL != "/inbox" {
		t.Fatalf("digest %+v", d)
	}
	if n, _ := s.Flush(ctx); n != 0 {
		t.Fatal("digest sent twice")
	}
}

func TestQuietWindow(t *testing.T) {
	at := func(h, m int) time.Time { return time.Date(2026, 1, 1, h, m, 0, 0, time.Local) }
	over := &Quiet{Start: "22:00", End: "07:30"}
	day := &Quiet{Start: "12:00", End: "14:00"}
	for _, c := range []struct {
		q    *Quiet
		t    time.Time
		want bool
	}{
		{over, at(23, 0), true}, {over, at(3, 0), true}, {over, at(7, 30), false}, {over, at(12, 0), false},
		{day, at(12, 0), true}, {day, at(14, 0), false}, {nil, at(3, 0), false},
		{&Quiet{Start: "08:00", End: "08:00"}, at(8, 0), false},
	} {
		if got := c.q.In(c.t); got != c.want {
			t.Errorf("%v at %v: %v", c.q, c.t.Format("15:04"), got)
		}
	}
	if (Settings{Quiet: &Quiet{Start: "25:00", End: "07:00"}}).Check() == nil {
		t.Error("bad clock accepted")
	}
}

// ntfy gets the same notice: title only, tap link to Nest, same mutes.
func TestNtfyChannel(t *testing.T) {
	var mu sync.Mutex
	var got []hit
	ntfy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		got = append(got, hit{r.Header.Clone(), append([]byte(r.URL.Path+" "), b...)})
		mu.Unlock()
	}))
	defer ntfy.Close()
	s, _ := Open(t.TempDir(), Config{NtfyServer: ntfy.URL, NtfyTopic: "crow-x", NtfyToken: "tk", NestURL: "https://nest.example/"})
	s.SaveSettings(Settings{Mute: []string{KindMission}})
	ctx := context.Background()
	s.Notify(ctx, Event{Kind: KindApproval, Title: "Approval waits: lambda", Ref: "a1", URL: "/inbox?item=a1"})
	s.Notify(ctx, Event{Kind: KindMission, Title: "Mission done: lambda", Ref: "m1"})
	if len(got) != 1 {
		t.Fatalf("ntfy hits %d", len(got))
	}
	h := got[0]
	if string(h.body) != "/crow-x Approval waits: lambda" {
		t.Fatalf("body %q", h.body)
	}
	if h.header.Get("Click") != "https://nest.example/inbox?item=a1" || h.header.Get("Authorization") != "Bearer tk" || h.header.Get("Tags") != KindApproval {
		t.Fatalf("headers %v", h.header)
	}
}

func TestPayloadCapsTitle(t *testing.T) {
	raw, err := Payload(Notice{Kind: KindAsk, Title: strings.Repeat("x", 500), Tag: "t", URL: "/inbox"})
	if err != nil {
		t.Fatal(err)
	}
	var n Notice
	json.Unmarshal(raw, &n)
	if len([]rune(n.Title)) != titleMax || len(raw) > MaxPayload {
		t.Fatalf("title %d runes, payload %d", len([]rune(n.Title)), len(raw))
	}
}

// RFC 8291 appendix A: the key schedule matches the published example.
func TestRFC8291Vector(t *testing.T) {
	dec := func(s string) []byte {
		b, err := b64.DecodeString(s)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	ua, err := ecdh.P256().NewPrivateKey(dec("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"))
	if err != nil {
		t.Fatal(err)
	}
	asPub := dec("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8")
	as, _ := ecdh.P256().NewPublicKey(asPub)
	secret, _ := ua.ECDH(as)
	cek, nonce, err := deriveKeys(secret, dec("BTBZMqHH6r4Tts7J_aSIgg"), dec("DGv6ra1nlYgDCS1FRnbzlw"), ua.PublicKey().Bytes(), asPub)
	if err != nil {
		t.Fatal(err)
	}
	if b64.EncodeToString(cek) != "oIhVW04MRdy2XN9CiKLxTg" || b64.EncodeToString(nonce) != "4h_95klXJ5E_qnoN" {
		t.Fatalf("cek %s nonce %s", b64.EncodeToString(cek), b64.EncodeToString(nonce))
	}
	d := device{priv: ua, auth: dec("BTBZMqHH6r4Tts7J_aSIgg")}
	body := dec("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN")
	if got := string(d.open(t, body)); got != "When I grow up, I want to be a watermelon" {
		t.Fatalf("plaintext %q", got)
	}
}

// item_531: an event that tells a prompt again replaces its held notice, and stays quiet once told.
func TestReplacesTellsAPromptOnce(t *testing.T) {
	srv, hits, _ := pushService(t, http.StatusCreated)
	s := newSender(t, srv, Config{})
	_, sub := newDevice(t, srv.URL+"/p")
	s.Subscribe(sub)
	s.SaveSettings(Settings{Quiet: &Quiet{Start: "22:00", End: "07:30"}, Mute: []string{KindApproval}})
	night := time.Date(2026, 12, 16, 23, 10, 0, 0, time.Local)
	s.Now = func() time.Time { return night }
	ctx := context.Background()
	prompt := func(id, kind string) string {
		ref := PromptRef("42", id)
		if err := s.Notify(ctx, Event{Kind: kind, Title: "Permission prompt: a", Ref: ref}); err != nil {
			t.Fatal(err)
		}
		return ref
	}
	ask := func(ref string, want int, what string) {
		t.Helper()
		*hits = nil
		if err := s.Notify(ctx, Event{Kind: KindAsk, Title: "Question from a", Ref: "ask " + ref, Urgent: true, Replaces: ref}); err != nil {
			t.Fatal(err)
		}
		if len(*hits) != want {
			t.Fatalf("%s: %d notices, want %d", what, len(*hits), want)
		}
	}
	ask(prompt("held", KindPrompt), 1, "the ask of a held prompt")
	if held, _ := s.Held(); len(held) != 0 {
		t.Fatalf("the prompt stays for the digest: %v", held)
	}
	ask(prompt("muted", KindApproval), 1, "the ask of a muted prompt")
	ref := prompt("digest", KindPrompt)
	s.Now = func() time.Time { return night.Add(9 * time.Hour) }
	if n, err := s.Flush(ctx); n != 1 || err != nil {
		t.Fatalf("flush %d %v", n, err)
	}
	ask(ref, 0, "the ask of a prompt the digest told")
}
