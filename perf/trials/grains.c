// A test port of the rules for falling powder and wandering nano bots. One cell is one 64-bit number,
// or with -DSPLIT seven arrays like in the game.
#include <stdint.h>
typedef uint64_t u64; typedef uint32_t u32; typedef uint8_t u8; typedef int8_t i8; typedef int16_t i16;
#define EX(n) __attribute__((export_name(#n)))
#define CB 5
#define CH 32
enum {EMPTY=0,SAND=1,FIRE=4,NANO=13};
static int W,H,CX,CY; static u8 *moved,*awake,*nextAwake; static u32 *rngs;
static const u8 OPEN[32]={[0]=1,[4]=1,[6]=1,[7]=1,[19]=1,[22]=1}; static const u8 STATE_OF[32]={[1]=1,[2]=2,[3]=5,[4]=4,[5]=5,[6]=3,[7]=3,[8]=2,[9]=2,[10]=5,[11]=2,[12]=1,[13]=2,[14]=1,[15]=5,[16]=1,[17]=2,[18]=5,[19]=3,[20]=5,[21]=2,[22]=6};
static const float DENS[32]={[1]=10,[2]=5,[8]=5,[9]=4,[11]=20,[12]=3,[13]=8,[14]=12,[21]=30};
#ifdef SPLIT
static u8 *cells,*shade; static i16 *life; static i8 *vx,*vy; static float *temp;
#define TY(i) cells[i]
#define VY(i) vy[i]
#define LIFE(i) life[i]
static inline void swapc(int i,int j){ u8 a=cells[i];cells[i]=cells[j];cells[j]=a; a=shade[i];shade[i]=shade[j];shade[j]=a; i16 l=life[i];life[i]=life[j];life[j]=l; i8 v=vx[i];vx[i]=vx[j];vx[j]=v; v=vy[i];vy[i]=vy[j];vy[j]=v; float t=temp[i]; if(t!=temp[j]){temp[i]=temp[j];temp[j]=t;} }
static inline void put(int i,int t,int l,int s){cells[i]=t;life[i]=l;shade[i]=s;vx[i]=vy[i]=0;temp[i]=20;}
#else
typedef struct {u8 type,shade; i8 vy,vx; i16 life,temp;} C; typedef union {C c; u64 w;} Cell; static Cell* g;
#define TY(i) g[i].c.type
#define VY(i) g[i].c.vy
#define LIFE(i) g[i].c.life
static inline void swapc(int i,int j){ u64 a=g[i].w; g[i].w=g[j].w; g[j].w=a; }
static inline void put(int i,int t,int l,int s){ Cell c; c.c=(C){t,s,0,0,l,160}; g[i]=c; }
#endif
extern u8 __heap_base;
EX(init) u32 init(int w,int h){ W=w;H=h;CX=(w+31)/32;CY=(h+31)/32; u32 p=((u32)&__heap_base+63)&~63u; int n=w*h;
#define AL(t,k) (t*)p; p=(p+(k)*sizeof(t)+63)&~63u
 moved=AL(u8,n); awake=AL(u8,CX*CY); nextAwake=AL(u8,CX*CY); rngs=AL(u32,64*16);
#ifdef SPLIT
 cells=AL(u8,n); shade=AL(u8,n); life=AL(i16,n); vx=AL(i8,n); vy=AL(i8,n); temp=AL(float,n);
#else
 g=AL(Cell,n);
#endif
 for(int k=0;k<64;k++) rngs[k*16]=123456789+k*7919; return p; }
typedef struct {u32 r;} R;
static inline u32 rnd(R*r){u32 t=r->r;t^=t<<13;t^=t>>17;t^=t<<5;return r->r=t;}
#define P(x) (u32)((x)*4294967295.0)
EX(fill) void fill(int type,double p){ R r={99}; for(int i=0;i<W*H;i++) if(rnd(&r)<=P(p)) put(i,type,type==NANO?150+rnd(&r)%200:0,rnd(&r)%30); else put(i,0,0,0); for(int c=0;c<CX*CY;c++) nextAwake[c]=1; }
static inline void wake(int x,int y){ int c=(y>>CB)*CX+(x>>CB); nextAwake[c]=1; int ex=x&31,ey=y&31; if(ex!=0&&ex!=31&&ey!=0&&ey!=31)return;
 int dx=ex==0?(x>0?-1:0):ex==31&&x<W-1?1:0, dy=ey==0?(y>0?-CX:0):ey==31&&y<H-1?CX:0; nextAwake[c+dx]=1;nextAwake[c+dy]=1;nextAwake[c+dx+dy]=1; }
static inline void move(int i,int x,int y,int j,int nx,int ny){ swapc(i,j); moved[i]=1;moved[j]=1; wake(x,y); wake(nx,ny); }
static inline int keepsUp(int i,int u){ return VY(u)>=16 && STATE_OF[TY(u)]!=5; }
static inline int cellsFor(R*r,int v){ return (v+(rnd(r)>>28))>>4; }
static inline int mn(int a,int b){return a<b?a:b;}
static int landed,spare; 
static inline int fall(R*r,int i,int x,int y,int c,int maxf,int*ld,int*sp){ int room=H-1-y; *ld=i;*sp=0; if(!room)return 0;
 if(!OPEN[TY(i+W)]){ if(keepsUp(i,i+W)){ VY(i)=mn(mn(VY(i)+1,VY(i+W)),maxf); nextAwake[c]=1; return 1;} *sp=cellsFor(r,VY(i)); return 0; }
 int sp0=mn(VY(i)+1,maxf); VY(i)=sp0; nextAwake[c]=1; int want=cellsFor(r,sp0); if(!want)return 1; int n=1; while(n<want&&n<room&&OPEN[TY(i+(n+1)*W)])n++; int to=i+n*W; move(i,x,y,to,x,y+n); *ld=to; if(n==want)return 1;
 if(n<room&&keepsUp(to,to+W)){VY(to)=mn(sp0,VY(to+W));return 1;} *sp=want-n; return 0; }
static inline int slideWay(R*r,int i,int x,int type){ int a=x>0?TY(i+W-1):-1,b=x<W-1?TY(i+W+1):-1; float d=DENS[type]; int l=a>=0&&(OPEN[a]||(STATE_OF[a]==2&&DENS[a]<d)),q=b>=0&&(OPEN[b]||(STATE_OF[b]==2&&DENS[b]<d)); return l&&q?((rnd(r)>>31)?-1:1):l?-1:q?1:0; }
static void powder(R*r,int i,int x,int y,int c,int type){ if(VY(i)==0&&y<H-1&&x>0&&x<W-1&&TY(i+W)==type&&TY(i+W-1)==type&&TY(i+W+1)==type)return;
 int sp; if(fall(r,i,x,y,c,100,&i,&sp))return; y=i/W; int left=mn(4,sp); if(left<1)left=1; int slid=0;
 while(left-->0&&y<H-1){ if(OPEN[TY(i+W)]){move(i,x,y,i+W,x,y+1);i+=W;y++;continue;} int way=slideWay(r,i,x,type); if(!way)break; int wet=!OPEN[TY(i+W+way)]; if(wet&&(rnd(r)>>31)){nextAwake[c]=1;return;} move(i,x,y,i+W+way,x+way,y+1); i+=W+way;x+=way;y++;slid=1; if(wet)break; }
 if(slid){VY(i)=(VY(i)*3)>>2;return;} VY(i)= i+W<W*H&&STATE_OF[TY(i+W)]!=5?VY(i+W):0; }
static const i8 DX[8]={0,0,-1,1,-1,1,-1,1},DY[8]={-1,1,0,0,-1,-1,1,1};
static void nano(R*r,int i,int x,int y,int c){ nextAwake[c]=1; int k; for(k=0;k<8;k++){int nx=x+DX[k],ny=y+DY[k]; if(nx<0||nx>=W||ny<0||ny>=H)continue; int t=TY(ny*W+nx); if(t==FIRE||(!OPEN[t]&&t!=NANO))break;} (void)k;
 if(--LIFE(i)<=0){LIFE(i)=200;} int q=rnd(r)%9,dx=q%3-1,dy=q/3-1; if(!dx&&!dy)return; 
 #define AT (x+dx<0||x+dx>=W||y+dy<0||y+dy>=H?-1:TY(i+dy*W+dx))
 if(AT==NANO){dx=-dx;dy=-dy;} if(AT==EMPTY)move(i,x,y,i+dy*W+dx,x+dx,y+dy); }
EX(begin) void begin(void){ u8*a=awake;awake=nextAwake;nextAwake=a; __builtin_memset(nextAwake,0,CX*CY); __builtin_memset(moved,0,W*H); }
EX(run) void run(int c0,int c1,int id,int reacting){ R r={rngs[id*16]}; for(int y=H-1;y>=0;y--){ int rc=(y>>CB)*CX,row=y*W,fw=rnd(&r)>>31; for(int k=c0;k<c1;k++){ int cx=fw?k:c0+c1-1-k,c=rc+cx; if(!awake[c])continue; if(!reacting)nextAwake[c]=1; int x0=cx*CH,x1=mn(W,x0+CH),end=fw?x1:x0-1,dx=fw?1:-1; for(int x=fw?x0:x1-1;x!=end;x+=dx){int i=row+x,t=TY(i); if(t==EMPTY||moved[i])continue; switch(STATE_OF[t]){case 1:powder(&r,i,x,y,c,t);break; case 2: if(t==NANO&&reacting)nano(&r,i,x,y,c);break;}}}} rngs[id*16]=r.r; }
EX(count) int count(int type){int n=0;for(int i=0;i<W*H;i++)n+=TY(i)==type;return n;}
