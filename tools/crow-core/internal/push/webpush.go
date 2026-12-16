// Package push sends a short notice to the owner's phone when something needs them
// (item_178): an ask or an approval in the inbox, a session permission prompt, a mission
// that ended. Two channels share one sender: Web Push to the installed Nest PWA and ntfy.
// A notice carries a kind, a title and a link, never the work text.
package push

// Web Push with VAPID (RFC 8030, 8291, 8292) on the standard library.

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// recordSize is the aes128gcm record size: one record holds the whole payload.
const recordSize = 4096

// MaxPayload is the longest plaintext that keeps the body (header, tag, delimiter) under 4096 bytes.
const MaxPayload = recordSize - 16 - 1 - 86

var b64 = base64.RawURLEncoding

// Keys is the VAPID key pair of this core.
type Keys struct {
	priv *ecdsa.PrivateKey
}

type keyFile struct {
	Private string `json:"private"`
	Public  string `json:"public"`
}

// LoadKeys reads the VAPID pair at path, or writes a new one there (0600).
func LoadKeys(path string) (*Keys, error) {
	raw, err := os.ReadFile(path)
	if err == nil {
		var f keyFile
		if err := json.Unmarshal(raw, &f); err != nil {
			return nil, fmt.Errorf("%s: %w", path, err)
		}
		d, err := b64.DecodeString(f.Private)
		if err != nil {
			return nil, fmt.Errorf("%s: private: %w", path, err)
		}
		priv, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), d)
		if err != nil {
			return nil, fmt.Errorf("%s: private: %w", path, err)
		}
		return &Keys{priv: priv}, nil
	}
	if !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	k := &Keys{priv: priv}
	d, err := priv.Bytes()
	if err != nil {
		return nil, err
	}
	out, _ := json.Marshal(keyFile{Private: b64.EncodeToString(d), Public: k.Public()})
	if err := writePrivate(path, out); err != nil {
		return nil, err
	}
	return k, nil
}

// Public is the application server key Nest subscribes with (uncompressed point, base64url).
func (k *Keys) Public() string {
	p, _ := k.priv.PublicKey.Bytes()
	return b64.EncodeToString(p)
}

// jwt signs the VAPID claim for the push service at endpoint.
func (k *Keys) jwt(endpoint, sub string, now time.Time) (string, error) {
	u, err := url.Parse(endpoint)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return "", fmt.Errorf("bad endpoint %q", endpoint)
	}
	head := b64.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`))
	claims, _ := json.Marshal(map[string]any{
		"aud": u.Scheme + "://" + u.Host,
		"exp": now.Add(12 * time.Hour).Unix(),
		"sub": sub,
	})
	signed := head + "." + b64.EncodeToString(claims)
	h := sha256.Sum256([]byte(signed))
	r, s, err := ecdsa.Sign(rand.Reader, k.priv, h[:])
	if err != nil {
		return "", err
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	s.FillBytes(sig[32:])
	return signed + "." + b64.EncodeToString(sig), nil
}

// Subscription is one browser's PushSubscription, as Nest posts it.
type Subscription struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
	Device  string `json:"device,omitempty"`
	Created string `json:"created,omitempty"`
}

// Check reports why a subscription cannot be used, or nil.
func (s Subscription) Check() error {
	u, err := url.Parse(s.Endpoint)
	if err != nil || u.Scheme != "https" || u.Host == "" {
		return errors.New("endpoint: want an https URL")
	}
	if p, err := b64.DecodeString(strings.TrimRight(s.Keys.P256dh, "=")); err != nil || len(p) != 65 {
		return errors.New("keys.p256dh: want a P-256 point")
	}
	if a, err := b64.DecodeString(strings.TrimRight(s.Keys.Auth, "=")); err != nil || len(a) != 16 {
		return errors.New("keys.auth: want 16 bytes")
	}
	return nil
}

// encrypt seals payload for the subscription (aes128gcm, one record).
func encrypt(sub Subscription, payload []byte) ([]byte, error) {
	if len(payload) > MaxPayload {
		return nil, fmt.Errorf("payload %d bytes, max %d", len(payload), MaxPayload)
	}
	uaRaw, err := b64.DecodeString(strings.TrimRight(sub.Keys.P256dh, "="))
	if err != nil {
		return nil, err
	}
	auth, err := b64.DecodeString(strings.TrimRight(sub.Keys.Auth, "="))
	if err != nil {
		return nil, err
	}
	ua, err := ecdh.P256().NewPublicKey(uaRaw)
	if err != nil {
		return nil, err
	}
	as, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	secret, err := as.ECDH(ua)
	if err != nil {
		return nil, err
	}
	asRaw := as.PublicKey().Bytes()
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	cek, nonce, err := deriveKeys(secret, auth, salt, uaRaw, asRaw)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	var body bytes.Buffer
	body.Write(salt)
	_ = binary.Write(&body, binary.BigEndian, uint32(recordSize))
	body.WriteByte(byte(len(asRaw)))
	body.Write(asRaw)
	body.Write(gcm.Seal(nil, nonce, append(append([]byte{}, payload...), 2), nil))
	return body.Bytes(), nil
}

// deriveKeys is the RFC 8291 key schedule: content key and nonce from the ECDH secret.
func deriveKeys(secret, auth, salt, uaPub, asPub []byte) (cek, nonce []byte, err error) {
	prkKey, err := hkdf.Extract(sha256.New, secret, auth)
	if err != nil {
		return nil, nil, err
	}
	info := "WebPush: info\x00" + string(uaPub) + string(asPub)
	ikm, err := hkdf.Expand(sha256.New, prkKey, info, 32)
	if err != nil {
		return nil, nil, err
	}
	prk, err := hkdf.Extract(sha256.New, ikm, salt)
	if err != nil {
		return nil, nil, err
	}
	if cek, err = hkdf.Expand(sha256.New, prk, "Content-Encoding: aes128gcm\x00", 16); err != nil {
		return nil, nil, err
	}
	nonce, err = hkdf.Expand(sha256.New, prk, "Content-Encoding: nonce\x00", 12)
	return cek, nonce, err
}

// ErrGone means the push service dropped the subscription (404 or 410): forget it.
var ErrGone = errors.New("subscription gone")

// sendWeb posts one encrypted notice to the subscription's push service.
func (k *Keys) sendWeb(ctx context.Context, c *http.Client, sub Subscription, contact string, payload []byte, urgent bool, now time.Time) error {
	body, err := encrypt(sub, payload)
	if err != nil {
		return err
	}
	tok, err := k.jwt(sub.Endpoint, contact, now)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, sub.Endpoint, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("TTL", "86400")
	req.Header.Set("Urgency", map[bool]string{true: "high", false: "normal"}[urgent])
	req.Header.Set("Authorization", "vapid t="+tok+", k="+k.Public())
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	msg, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
	switch {
	case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusGone:
		return ErrGone
	case resp.StatusCode >= 300:
		return fmt.Errorf("push service %d: %s", resp.StatusCode, strings.TrimSpace(string(msg)))
	}
	return nil
}

// writePrivate writes data at path with mode 0600, through a temp file.
func writePrivate(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
