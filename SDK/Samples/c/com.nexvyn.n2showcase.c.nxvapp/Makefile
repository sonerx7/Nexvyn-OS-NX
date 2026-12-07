# CyberDrive N2 Native C Showcase - Windowed .nxvmod Builder
.SUFFIXES:
ifeq ($(strip $(DEVKITPRO)),)
$(error "Please set DEVKITPRO in your environment")
endif
include $(DEVKITPRO)/libnx/switch_rules

TARGET   := cyberdrive
BUILD    := build
LOCAL_NXN := $(abspath $(CURDIR)/../../../../native)
PUBLIC_NXN := $(abspath $(CURDIR)/../../../Languages/c/native-kit/sdk/native)
NXN      ?= $(or $(wildcard $(LOCAL_NXN)),$(PUBLIC_NXN))
ARCH     := -march=armv8-a+crc+crypto -mtune=cortex-a57 -mtp=soft -fPIC
CFLAGS   := -g -Wall -O2 -ffunction-sections $(ARCH) -D__SWITCH__ -I$(NXN)/include -I$(PORTLIBS)/include -I$(LIBNX)/include
LDFLAGS  := -shared -nostartfiles -nostdlib -g $(ARCH) -Wl,-Bsymbolic -Wl,-z,now -Wl,-z,text \
            -Wl,-z,max-page-size=0x1000 -Wl,--hash-style=sysv -Wl,--gc-sections -Wl,--undefined=nxnwin_identity

.PHONY: all clean
all: $(TARGET).nxvmod

$(BUILD)/main.o: main.c
	@mkdir -p $(BUILD)
	$(CC) $(CFLAGS) -c $< -o $@

$(TARGET).nxvmod: $(BUILD)/main.o $(NXN)/lib/libnexvyn_window.a
	$(CC) $(LDFLAGS) $(BUILD)/main.o -L$(NXN)/lib -lnexvyn_window -L$(PORTLIBS)/lib -lglad -lgcc -o $@
	@rm -rf $(BUILD)
	@echo built $@

clean:
	@rm -rf $(BUILD) $(TARGET).nxvmod
