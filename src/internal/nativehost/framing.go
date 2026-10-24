package nativehost

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"
)

// Chrome limits: messages to the extension may be at most 1 MiB, messages
// from the extension at most 64 MiB.
const (
	MaxOutgoing = 1 << 20
	MaxIncoming = 64 << 20
)

var ErrTooLarge = errors.New("native message exceeds size limit")

// ReadMessage reads one length-prefixed native message and decodes it into v.
func ReadMessage(r io.Reader, v any) error {
	var size uint32
	if err := binary.Read(r, binary.LittleEndian, &size); err != nil {
		return err
	}
	if size > MaxIncoming {
		return fmt.Errorf("%w: %d bytes", ErrTooLarge, size)
	}
	buf := make([]byte, size)
	if _, err := io.ReadFull(r, buf); err != nil {
		return err
	}
	return json.Unmarshal(buf, v)
}

// Writer serializes length-prefixed messages to w.
type Writer struct {
	mu sync.Mutex
	w  io.Writer
}

func NewWriter(w io.Writer) *Writer { return &Writer{w: w} }

// Write encodes v and writes it as one native message.
func (w *Writer) Write(v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if len(data) > MaxOutgoing {
		return fmt.Errorf("%w: %d bytes", ErrTooLarge, len(data))
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	header := make([]byte, 4)
	binary.LittleEndian.PutUint32(header, uint32(len(data)))
	if _, err := w.w.Write(append(header, data...)); err != nil {
		return err
	}
	return nil
}
