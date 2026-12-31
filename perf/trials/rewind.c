#include <stdint.h>
#define EX(n) __attribute__((export_name(#n)))
extern uint8_t __heap_base;
// packs n cells, keeps the difference with what was shown last, like Playback.scan
EX(save) int save(int n,const uint8_t*restrict cells,const uint8_t*restrict shade,const int8_t*restrict vy,const int16_t*restrict life,const float*restrict temp,int32_t*restrict shown,int16_t*restrict shownT,int32_t*restrict out,int16_t*restrict outT){ int32_t any=0;
 for(int i=0;i<n;i++){ int32_t v=cells[i]?cells[i]|shade[i]<<5|(int32_t)vy[i]<<10|(int32_t)life[i]<<17:0; int32_t d=shown[i]^v; any|=d; shown[i]=v; out[i]=d; }
 for(int i=0;i<n;i++){ int16_t v=__builtin_wasm_trunc_saturate_s_i32_f32(__builtin_floorf(temp[i]*8.f+.5f)); int16_t d=shownT[i]^v; any|=d; shownT[i]=v; outT[i]=d; } return any; }
