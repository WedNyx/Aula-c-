import { useEffect, useMemo, useState } from "react";
import { BatteryCharging, BatteryLow, BatteryMedium, Clock, Cloud, CloudMoon, CloudRain, CloudSun, Moon, Sun } from "lucide-react";
import { publicApis } from "../lib/publicApis.js";
import { BRASILIA_TIME_ZONE, epochAtTick, makeSynchronizedTimeBase, millisecondsToNextSecond } from "../lib/platformClock.js";
import { ceuDoCodigo, publicarClima } from "../lib/clima.ts";
import { LuaDeHoje } from "./Lua.jsx";
import "../clima.css";

const WEATHER_LABELS = {
  0:"Céu limpo",1:"Predomínio de sol",2:"Parcialmente nublado",3:"Nublado",
  45:"Neblina",48:"Neblina",51:"Garoa",53:"Garoa",55:"Garoa forte",
  61:"Chuva fraca",63:"Chuva",65:"Chuva forte",80:"Pancadas",81:"Pancadas",82:"Pancadas fortes",95:"Trovoadas",
};

function useNotebookBattery() {
  const [battery,setBattery]=useState(null);
  useEffect(()=>{
    let active=true,manager;
    const update=()=>active&&manager&&setBattery({level:Math.round(manager.level*100),charging:manager.charging});
    if(typeof navigator==="undefined"||typeof navigator.getBattery!=="function") return;
    navigator.getBattery().then(value=>{if(!active)return;manager=value;update();manager.addEventListener("levelchange",update);manager.addEventListener("chargingchange",update);}).catch(()=>{});
    return()=>{active=false;manager?.removeEventListener("levelchange",update);manager?.removeEventListener("chargingchange",update);};
  },[]);
  return battery;
}

export function PlatformStatusBar() {
  const battery=useNotebookBattery();
  const [weather,setWeather]=useState(null);
  const [timeBase,setTimeBase]=useState(null);
  const [tick,setTick]=useState(Date.now());

  useEffect(()=>{
    let active=true;
    const loadWeather=()=>publicApis.weather(-15.7939,-47.8828,1).then(r=>{if(!active)return;const agora=r.data?.current||null;setWeather(agora);publicarClima(agora);}).catch(()=>{});
    const loadTime=()=>{
      const requestStartedAt=Date.now();
      return publicApis.time().then(r=>{
      if(!active)return;
      const receivedAt=Date.now();
      setTimeBase(makeSynchronizedTimeBase(r.data,requestStartedAt,receivedAt));
    }).catch(()=>{if(active)setTimeBase(null);});
    };
    loadWeather(); loadTime();
    const weatherTimer=setInterval(loadWeather,15*60*1000);
    const timeTimer=setInterval(loadTime,10*60*1000);
    let tickTimer;
    const scheduleTick=()=>{
      tickTimer=setTimeout(()=>{setTick(Date.now());scheduleTick();},millisecondsToNextSecond());
    };
    const syncVisibleClock=()=>{if(document.visibilityState==="visible"){setTick(Date.now());loadTime();}};
    scheduleTick();
    document.addEventListener("visibilitychange",syncVisibleClock);
    return()=>{active=false;clearInterval(weatherTimer);clearInterval(timeTimer);clearTimeout(tickTimer);document.removeEventListener("visibilitychange",syncVisibleClock);};
  },[]);

  const brasiliaTime=useMemo(()=>{
    const date=new Date(epochAtTick(timeBase,tick));
    return date.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:BRASILIA_TIME_ZONE});
  },[tick,timeBase]);

  const weatherText=weather?`${Math.round(weather.temperature_2m)}°C · ${WEATHER_LABELS[weather.weather_code]||"Clima atualizado"}`:"Clima carregando";
  const batteryText=battery?<>{battery.level}%{battery.charging&&<span className="detalhe"> · carregando</span>}</>:<><span className="detalhe">não disponível</span><span className="so-celular" aria-hidden="true">–</span></>;
  const low=battery&&battery.level<=20&&!battery.charging;

  const noite=weather?.is_day===0,ceu=ceuDoCodigo(weather?.weather_code);
  const IconeClima=!weather?Cloud:ceu==="chuva"?CloudRain:ceu==="nuvens"?(noite?CloudMoon:CloudSun):noite?Moon:Sun;
  const IconeBateria=battery?.charging?BatteryCharging:low?BatteryLow:BatteryMedium;

  // faixa fina com espaço só dela: janelas e jogos terminam acima (ver "Faixa de baixo" em theme.css)
  return <aside className="platform-status-bar" aria-label="Informações do notebook, de Brasília e da lua">
    <span title={timeBase?"Horário de Brasília sincronizado pela TimeAPI.io":"Horário de Brasília calculado pelo relógio do notebook"}><Clock size={15} aria-hidden="true"/><b>{brasiliaTime}</b></span>
    <span title="Clima de Brasília fornecido pelo Open-Meteo"><IconeClima size={15} aria-hidden="true"/><b>{weatherText}</b></span>
    <span className={low?"battery-low":""} title={battery?"Bateria informada pelo navegador":"Este navegador não permite consultar a bateria"}><IconeBateria size={16} aria-hidden="true"/><b>{batteryText}</b></span>
    <LuaDeHoje/>
  </aside>;
}
